import type { VaultDocuments } from '../../view/source';
import type { App, View } from 'obsidian';
import { replaceMethod } from '../../core/hooks';
import {
  NestedPropertyEditor,
  type NativePropertyControl,
  type NativePropertyControls,
  type NativePropertyType,
} from './editor';
import type { ViewFeature } from '../../view/feature';

interface PropertyEntry {
  key: string;
  value: unknown;
}
interface PropertyContext {
  key: string;
  sourcePath: string;
  app: App;
  onChange(value: unknown): void;
  blur(): void;
  hoverSource?: string;
}
interface Widget {
  type: string;
  icon: string;
  name: () => string;
  render: (element: HTMLElement, value: unknown, context: PropertyContext) => NativePropertyControl;
}
interface TypeInfo {
  expected: Widget;
  inferred: Widget;
}
interface TypeManager {
  getTypeInfo: (...args: unknown[]) => TypeInfo;
  getAllProperties?: () => Record<string, { name: string; widget: string }>;
  trigger: (event: 'changed', key: string) => void;
  registeredTypeWidgets: Record<string, Widget>;
}

/** Native Properties contracts stay isolated here; only type resolution is wrapped. */
function installNestedProperties(
  app: App,
  sources: VaultDocuments,
  report: (message: string) => void,
) {
  const manager = (app as App & { metadataTypeManager?: TypeManager }).metadataTypeManager;
  if (
    !manager ||
    typeof manager.getTypeInfo !== 'function' ||
    typeof manager.trigger !== 'function' ||
    !manager.registeredTypeWidgets
  ) {
    report('Nested Properties unavailable: native property type resolution is missing');
    return { refresh() {}, dispose() {} };
  }
  const nativeTypes = ['checkbox', 'date', 'datetime', 'multitext', 'number', 'text'] as const;
  const nativeWidgets = new Map<NativePropertyType, Widget>();
  for (const type of nativeTypes) {
    const widget = manager.registeredTypeWidgets[type];
    if (
      typeof widget?.render === 'function' &&
      typeof widget.name === 'function' &&
      widget.type === type
    )
      nativeWidgets.set(type, widget);
  }
  if (!nativeWidgets.has('text')) {
    report('Nested Properties unavailable: the native Text widget is missing');
    return { refresh() {}, dispose() {} };
  }
  const types: NativePropertyControls['types'] = new Map(
    Array.from(nativeWidgets, ([type, widget]) => [
      type,
      { name: widget.name(), icon: widget.icon },
    ]),
  );
  const original = manager.getTypeInfo;
  const inferredType = (value: unknown): NativePropertyType | undefined => {
    // The empty name asks for inference without using a vault-wide assignment.
    try {
      const inferred = original.call(manager, '', value)?.inferred?.type as NativePropertyType;
      const compatible = Array.isArray(value)
        ? inferred === 'multitext'
        : typeof value === 'number'
          ? inferred === 'number'
          : typeof value === 'boolean'
            ? inferred === 'checkbox'
            : typeof value === 'string'
              ? inferred === 'date' || inferred === 'datetime'
              : inferred === 'text';
      if (compatible && nativeWidgets.has(inferred)) return inferred;
    } catch {
      // A host with a different resolver signature keeps the source-aware defaults.
    }
  };
  const owners = new Set<NestedPropertyEditor>();
  const widgets = new WeakMap<
    HTMLElement,
    { owner: NestedPropertyEditor; path: string; key: string }
  >();
  const keys = new Set<string>();
  const panels = new Map<
    HTMLElement,
    { observer: MutationObserver; owners: Map<NestedPropertyEditor, HTMLElement> }
  >();
  const cleanup = app.workspace.on('layout-change', () => {
    window.requestAnimationFrame(() => {
      // The properties of an open note leave the page while it loads or scrolls, and come back.
      const open: (HTMLElement | undefined)[] = [];
      app.workspace.iterateAllLeaves(({ view }) => {
        open.push(
          (view as View & { metadataEditor?: { containerEl?: HTMLElement } }).metadataEditor
            ?.containerEl,
        );
      });
      for (const owner of owners)
        if (
          !owner.containerEl.isConnected &&
          !open.some((properties) => properties?.contains(owner.containerEl))
        )
          owner.unload();
    });
  });
  let active = true;
  const widget = {
    type: 'markdown-plus-nested',
    icon: 'lucide-braces',
    name: () => 'Nested',
    default: () => ({}),
    validate: (value: unknown) =>
      value == null || value === '' || (typeof value === 'object' && !(value instanceof Date)),
    render(element: HTMLElement, _entry: unknown, context: PropertyContext) {
      const previous = widgets.get(element);
      const state =
        previous?.path === context.sourcePath && previous.key === context.key
          ? previous.owner.expanded
          : undefined;
      previous?.owner.unload();
      const owner = new NestedPropertyEditor(
        app,
        sources,
        element,
        context.key,
        context.sourcePath,
        {
          types,
          infer: inferredType,
          propertyNames: () =>
            Object.values(manager.getAllProperties?.() ?? {}).map(({ name, widget }) => ({
              name,
              icon: manager.registeredTypeWidgets[widget]?.icon,
            })),
          render(target, type, value, label, onChange, blur) {
            const control = nativeWidgets
              .get(type)
              ?.render(target, value, { ...context, key: label, onChange, blur });
            // The date control of Obsidian 1.16 is a group of labelled parts.
            target
              .querySelector('[role="group"], input, [contenteditable]')
              ?.setAttribute('aria-label', label);
            return control;
          },
        },
        state,
      );
      widgets.set(element, { owner, path: context.sourcePath, key: context.key });
      owners.add(owner);
      owner.register(() => owners.delete(owner));
      owner.load();
      const root = element.closest<HTMLElement>('.metadata-container') ?? element;
      let panel = panels.get(root);
      if (!panel) {
        const members = new Map<NestedPropertyEditor, HTMLElement>();
        const observer = new MutationObserver((records) => {
          for (const [child, target] of members)
            if (
              child.containerEl.parentElement !== target ||
              (!target.isConnected && records.some((record) => record.target.isConnected))
            )
              child.unload();
        });
        observer.observe(root, { childList: true, subtree: true });
        panel = { observer, owners: members };
        panels.set(root, panel);
      }
      panel.owners.set(owner, element);
      const membership = panel;
      owner.register(() => {
        membership.owners.delete(owner);
        if (!membership.owners.size) {
          membership.observer.disconnect();
          panels.delete(root);
        }
      });
      return owner;
    },
  };
  const previous = manager.registeredTypeWidgets[widget.type];
  const registerWidget = () => {
    const registry = manager.registeredTypeWidgets;
    if (registry[widget.type] === widget) return;
    const entries = Object.keys(registry);
    const number = entries.indexOf('number');
    // Obsidian lists the widgets in registration order. Keep the registry and
    // the relative order of every other widget intact.
    if (!Object.hasOwn(registry, widget.type) && number >= 0 && Object.isExtensible(registry)) {
      const tail = entries.slice(number).map((key) => ({
        key,
        descriptor: Object.getOwnPropertyDescriptor(registry, key)!,
      }));
      if (tail.every(({ descriptor }) => descriptor.configurable)) {
        for (const { key } of tail) Reflect.deleteProperty(registry, key);
        registry[widget.type] = widget;
        for (const { key, descriptor } of tail) Object.defineProperty(registry, key, descriptor);
        return;
      }
    }
    registry[widget.type] = widget;
  };
  registerWidget();
  const restore = replaceMethod(
    manager,
    'getTypeInfo',
    function (this: TypeManager, ...args: unknown[]) {
      const info = Reflect.apply(original, this, args);
      const entry =
        typeof args[0] === 'object' && args[0] !== null
          ? (args[0] as PropertyEntry)
          : { key: args[0], value: args[1] };
      const complex =
        entry.value !== null && typeof entry.value === 'object' && !(entry.value instanceof Date);
      if (typeof entry.key === 'string' && (complex || info?.expected === widget))
        keys.add(entry.key);
      if (!complex) return info;
      if (!active) return info;
      if (!info?.expected || !info.inferred || typeof entry.key !== 'string') {
        active = false;
        report('Nested Properties disabled: the native type resolver contract changed');
        return info;
      }
      // Respect another plugin's deliberate object editor.
      if (info.expected === widget) return { ...info, inferred: widget };
      if (info.inferred.type !== 'unknown') return info;
      if (Array.isArray(entry.value) && entry.value.every((value) => typeof value === 'string'))
        return info;
      return { ...info, expected: widget, inferred: widget };
    },
  );
  const refresh = () => {
    if (active) registerWidget();
    else if (manager.registeredTypeWidgets[widget.type] === widget) {
      if (previous) manager.registeredTypeWidgets[widget.type] = previous;
      else delete manager.registeredTypeWidgets[widget.type];
    }
    for (const key of keys) manager.trigger('changed', key);
  };
  return {
    refresh,
    dispose() {
      app.workspace.offref(cleanup);
      active = false;
      restore();
      if (manager.registeredTypeWidgets[widget.type] === widget) {
        if (previous) manager.registeredTypeWidgets[widget.type] = previous;
        else delete manager.registeredTypeWidgets[widget.type];
      }
      refresh();
      for (const owner of [...owners]) owner.unload();
    },
  };
}

export const propertiesView: ViewFeature = {
  name: 'properties',
  standalone: true,
  load: (host) => {
    try {
      const properties = installNestedProperties(host.app, host.vault, (message) =>
        host.registry.diagnostics.add(message),
      );
      host.register(() => properties.dispose());
    } catch (error) {
      host.registry.diagnostics.add(`Nested Properties unavailable: ${String(error)}`);
    }
  },
};
