import {
  AbstractInputSuggest,
  Component,
  TFile,
  prepareFuzzySearch,
  setIcon,
  sortSearchResults,
  type App,
  type SearchMatches,
} from 'obsidian';
import { isAlias, isMap, isScalar, isSeq, type Node, type YAMLMap, type YAMLSeq } from 'yaml';
import { nativeCount, nativeText, renderSuggestionRow } from '../../view/native-ui';
import type { VaultDocuments } from '../../view/source';
import { addPropertyClipboard, propertyMenu, propertyTypeItem } from './menu';
import { editProperty, propertyDocument, type PropertyChange, type PropertyPath } from './source';

export type NativePropertyType = 'text' | 'number' | 'checkbox' | 'date' | 'datetime' | 'multitext';
interface PropertyName {
  name: string;
  icon?: string;
}
export interface NativePropertyControl {
  focus?(): void;
  finishPopoverEdit?(): void;
}
export interface NativePropertyControls {
  types: ReadonlyMap<NativePropertyType, { name: string; icon: string }>;
  infer?: (value: unknown) => NativePropertyType | undefined;
  propertyNames?: () => PropertyName[];
  render(
    element: HTMLElement,
    type: NativePropertyType,
    value: unknown,
    label: string,
    change: (value: unknown) => void,
    blur: () => void,
  ): NativePropertyControl | undefined;
}

class PropertyNameSuggest extends AbstractInputSuggest<PropertyName & { matches?: SearchMatches }> {
  constructor(
    app: App,
    input: HTMLInputElement,
    private names: PropertyName[],
  ) {
    super(app, input);
  }

  protected getSuggestions(query: string) {
    if (!query) return this.names;
    const search = prepareFuzzySearch(query);
    const results = this.names.flatMap((entry) => {
      const match = search(entry.name);
      return match ? [{ entry, match }] : [];
    });
    sortSearchResults(results);
    return results.map(({ entry, match }) => ({ ...entry, matches: match.matches }));
  }

  renderSuggestion(
    { name, icon, matches }: PropertyName & { matches?: SearchMatches },
    element: HTMLElement,
  ) {
    element.addClass('markdown-plus-property-suggestion');
    renderSuggestionRow(element, name, { icon, matches });
  }
}

type Collection = YAMLMap | YAMLSeq;
interface Revision {
  yaml: string;
}

function nativeValue(
  node: Node | undefined,
  infer?: NativePropertyControls['infer'],
): [NativePropertyType, unknown] | undefined {
  if (!node) return [infer?.(null) ?? 'text', null];
  if (isSeq(node)) {
    const values = node.items.map((item) => (isScalar(item) ? item.value : undefined));
    if (
      values.every((value) => typeof value === 'string') &&
      new Set(values).size === values.length
    )
      return [infer?.(values) ?? 'multitext', values];
  }
  if (!isScalar(node)) return;
  const { value, source } = node;
  if (value === null || typeof value === 'string') return ['text', value];
  if (typeof value === 'boolean') return [infer?.(value) ?? 'checkbox', value];
  if (typeof value === 'number' && Number.isFinite(value))
    return [infer?.(value) ?? 'number', value];
  if (value instanceof Date && source && /^\d{4}-\d{2}-\d{2}/.test(source)) {
    const type = infer?.(source);
    return [
      type === 'date' || type === 'datetime' ? type : source.length === 10 ? 'date' : 'datetime',
      source,
    ];
  }
}

export class NestedPropertyEditor extends Component {
  readonly containerEl: HTMLElement;
  private revision?: Revision;
  private tree?: HTMLElement;
  private panel?: HTMLElement;
  private suggestions?: PropertyNameSuggest;
  private generation = 0;
  private editing = Promise.resolve();
  private pending = 0;
  private alive = true;
  private focusPath?: string;
  private rendered = new Map<HTMLElement, NativePropertyControl>();

  constructor(
    private app: App,
    private sources: VaultDocuments,
    parent: HTMLElement,
    private key: string,
    private path: string,
    private controls: NativePropertyControls,
    readonly expanded = new Set<string>(['[]']),
  ) {
    super();
    this.containerEl = parent.createDiv('markdown-plus-properties');
    const property = parent.closest<HTMLElement>('.metadata-property');
    property?.classList.add('markdown-plus-property-owner');
    this.register(() => {
      this.alive = false;
      this.panel?.removeEventListener('keydown', this.navigatePanel, true);
      this.suggestions?.close();
      property?.classList.remove('markdown-plus-property-owner', 'is-nested-expanded');
      this.tree?.remove();
      this.containerEl.remove();
    });
    this.registerEvent(
      app.workspace.on('editor-change', (_editor, info) => {
        if (info.file?.path === path) void this.refresh();
      }),
    );
    this.registerEvent(
      app.metadataCache.on('changed', (file) => {
        if (file.path === path) void this.refresh();
      }),
    );
    void this.refresh();
  }

  focus() {
    const target =
      this.containerEl.querySelector<HTMLElement>('button') ??
      this.tree?.querySelector<HTMLElement>('[role="button"]');
    target?.focus();
  }

  /** Obsidian 1.16 calls this on every property before it leaves the note. */
  finishPopoverEdit() {
    for (const control of this.rendered.values()) control.finishPopoverEdit?.();
  }

  private async source() {
    const source = await this.sources.current(this.path);
    if (source === undefined) throw Error('The note no longer exists');
    return source;
  }

  private error(error: unknown) {
    const message =
      this.containerEl.querySelector('.metadata-error-title') ??
      this.containerEl
        .createDiv({ cls: 'metadata-error-container', attr: { role: 'alert' } })
        .createDiv('metadata-error-title');
    message.textContent = error instanceof Error ? error.message : String(error);
  }

  private async refresh() {
    if (this.pending) return;
    const generation = ++this.generation;
    try {
      const source = await this.source();
      if (!this.alive || this.pending || generation !== this.generation) return;
      const parsed = propertyDocument(source);
      if (parsed.text === this.revision?.yaml) return;
      const node = parsed.document.getIn([this.key], true) as Node | undefined;
      if (!node) return;
      this.revision = { yaml: parsed.text };
      const focused = this.containerEl.ownerDocument.activeElement;
      const focusedPath = this.tree?.contains(focused)
        ? focused?.closest<HTMLElement>('[data-nested-path]')?.dataset.nestedPath
        : undefined;
      this.suggestions?.close();
      this.suggestions = undefined;
      this.containerEl.empty();
      this.tree?.remove();
      this.rendered.clear();
      const property = this.containerEl.closest<HTMLElement>('.markdown-plus-property-owner');
      const panel = property?.parentElement ?? undefined;
      if (panel !== this.panel) {
        this.panel?.removeEventListener('keydown', this.navigatePanel, true);
        this.panel = panel;
        panel?.addEventListener('keydown', this.navigatePanel, true);
      }
      property?.classList.remove('is-nested-expanded');
      const collection = isMap(node) || isSeq(node);
      const empty = isScalar(node) && (node.value === null || node.value === '');
      const body = ((collection || empty) && property ? property : this.containerEl).createDiv(
        'markdown-plus-property-tree',
      );
      this.tree = body;
      body.addEventListener('keydown', (event) => this.navigate(event, body));
      if (collection) {
        this.disclosure(this.containerEl, body, [this.key], node, (open) =>
          property?.classList.toggle('is-nested-expanded', open),
        );
        this.children(body, node, [this.key]);
      } else if (empty) {
        property?.classList.add('is-nested-expanded');
        this.addProperty(body, [this.key]);
        this.addControl(body, 'Add item', () =>
          this.perform([this.key], { type: 'set', value: [''] }, [this.key, 0]),
        );
      } else body.setText(isScalar(node) ? String(node.value) : '*' + node.source);
      if (this.focusPath || focusedPath) {
        const rows = body.querySelectorAll<HTMLElement>('[data-nested-path]');
        const row = Array.from(rows).find(
          (row) => row.dataset.nestedPath === (this.focusPath ?? focusedPath),
        );
        const target = this.focusPath ? this.valueControl(row) : row;
        (target ?? row)?.focus();
        this.focusPath = undefined;
      }
    } catch (error) {
      if (this.alive && generation === this.generation) this.error(error);
    }
  }

  private valueControl(row?: HTMLElement) {
    return row?.querySelector<HTMLElement>(
      '.metadata-property-value :is([contenteditable], input, button, [tabindex="0"])',
    );
  }

  private navigatePanel = (event: KeyboardEvent) => {
    const tree = this.tree;
    const owner = tree?.closest('.markdown-plus-property-owner');
    if (
      !tree ||
      !owner ||
      tree.parentElement !== owner ||
      tree.hidden ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const target = event.target as HTMLElement;
    const origin = target.closest('.metadata-property');
    const forward =
      !event.shiftKey && (event.key === 'Tab' || (event.key === 'ArrowDown' && target === origin));
    const backward =
      event.key === 'Tab'
        ? event.shiftKey
        : !event.shiftKey && event.key === 'ArrowUp' && target === origin;
    const next =
      forward && origin === owner && !tree.contains(target)
        ? this.navigationRows(tree)[0]
        : backward && origin === owner.nextElementSibling
          ? this.navigationRows(tree).at(-1)
          : undefined;
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    next.focus();
  };

  private navigationRows(body: HTMLElement) {
    return [
      ...body.querySelectorAll<HTMLElement>('[data-nested-path], .markdown-plus-property-add'),
    ].filter((element) => !element.closest('[hidden]'));
  }

  private navigate(event: KeyboardEvent, body: HTMLElement) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>('[data-nested-path]');
    const entry = row ?? target.closest<HTMLElement>('.markdown-plus-property-add');
    if (!entry || !body.contains(entry)) return;
    let next: HTMLElement | undefined | null;
    if (event.key === 'Escape' && row && target !== row) next = row;
    else if (
      event.key === 'Tab' ||
      (!event.shiftKey && target === entry && ['ArrowUp', 'ArrowDown'].includes(event.key))
    ) {
      const entries = this.navigationRows(body);
      const index = entries.indexOf(entry);
      const backward = event.shiftKey || event.key === 'ArrowUp';
      if (index !== -1) next = entries[index + (backward ? -1 : 1)];
      if (!next) {
        const owner = body.closest<HTMLElement>('.markdown-plus-property-owner');
        if (backward) next = owner;
        else {
          const adjacent = owner?.nextElementSibling;
          if (adjacent?.matches('.metadata-property, .metadata-add-button'))
            next = adjacent as HTMLElement;
        }
      }
    } else if (target === row && event.key === 'ArrowLeft') {
      next = row.querySelector<HTMLElement>('.metadata-property-key-input');
    } else if (target === row && (event.key === 'ArrowRight' || event.key === 'Enter')) {
      next = this.valueControl(row);
    }
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    next.focus();
  }

  private perform(path: PropertyPath, change: PropertyChange, focusPath?: PropertyPath) {
    if (!this.alive || !this.revision) return;
    const revision = this.revision;
    this.pending++;
    this.editing = this.editing.then(async () => {
      try {
        if (revision !== this.revision)
          throw Error('This property changed. Review its current value and try again.');
        const source = await this.source();
        if (propertyDocument(source).text !== revision.yaml)
          throw Error('This property changed. Review its current value and try again.');
        const { from, to, insert } = editProperty(source, path, change);
        const next = source.slice(0, from) + insert + source.slice(to);
        if (next === source) return;
        const editor = this.sources.view(this.path)?.editor;
        if (editor) {
          if (editor.getValue() !== source) throw Error('The note changed before the edit');
          editor.replaceRange(insert, editor.offsetToPos(from), editor.offsetToPos(to), 'set');
        } else {
          const file = this.app.vault.getAbstractFileByPath(this.path);
          if (!(file instanceof TFile)) throw Error('The note no longer exists');
          await this.app.vault.process(file, (current) => {
            if (current !== source) throw Error('The note changed before the edit');
            return next;
          });
        }
        // Keep revisions shared by the currently mounted value widgets in sync.
        revision.yaml = propertyDocument(next).text;
        if (change.type !== 'set' || focusPath || path.length === 1) {
          this.revision = undefined;
          this.focusPath = focusPath && JSON.stringify(focusPath);
        }
      } catch (error) {
        if (this.alive) this.error(error);
      } finally {
        if (--this.pending === 0) void this.refresh();
      }
    });
  }

  private disclosure(
    parent: HTMLElement,
    body: HTMLElement,
    path: PropertyPath,
    node: Collection,
    update?: (open: boolean) => void,
  ) {
    const id = JSON.stringify(path.slice(1));
    const button = parent.createEl('button', {
      cls: 'clickable-icon collapse-icon markdown-plus-property-toggle',
      attr: { type: 'button' },
    });
    setIcon(button, 'right-triangle');
    const count = button.createSpan('markdown-plus-property-count');
    const render = () => {
      const open = this.expanded.has(id);
      body.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute(
        'aria-label',
        open
          ? nativeText('interface.sidebarCollapse', 'Collapse')
          : nativeText('interface.sidebarExpand', 'Expand'),
      );
      button.classList.toggle('is-collapsed', !open);
      count.setText(
        open ? '' : nativeCount(isMap(node) ? 'properties' : 'item', node.items.length),
      );
      update?.(open);
    };
    button.onclick = (event) => {
      event.stopPropagation();
      if (!this.expanded.delete(id)) this.expanded.add(id);
      render();
    };
    render();
    return button;
  }

  private children(parent: HTMLElement, node: Collection, path: PropertyPath) {
    if (isMap(node)) {
      for (const { key, value } of node.items)
        if (isScalar(key) && typeof key.value === 'string')
          this.row(parent, [...path, key.value], value as Node | undefined);
    } else node.items.forEach((value, index) => this.row(parent, [...path, index], value as Node));
    if (isMap(node)) this.addProperty(parent, path, node);
    else
      this.addControl(parent, 'Add item', () =>
        this.perform(path, { type: 'add', value: '' }, [...path, node.items.length]),
      );
  }

  private addControl(parent: HTMLElement, label: string, add: () => void) {
    const control = parent.createDiv({
      cls: 'metadata-add-button text-icon-button markdown-plus-property-add',
      attr: { role: 'button', tabindex: '0' },
    });
    setIcon(control.createSpan('text-button-icon'), 'plus');
    control.createSpan({ cls: 'text-button-label', text: label });
    const activate = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      add();
    };
    control.onclick = activate;
    control.onkeydown = (event) => {
      if (!event.isComposing && (event.key === 'Enter' || event.key === ' ')) activate(event);
    };
    return control;
  }

  private addProperty(parent: HTMLElement, path: PropertyPath, node?: YAMLMap) {
    const add = this.addControl(
      parent,
      nativeText('properties.labelAddPropertyButton', 'Add property'),
      () => {
        const opened = parent.querySelector<HTMLInputElement>(
          ':scope > .markdown-plus-property-draft-row .markdown-plus-property-draft',
        );
        if (opened) return opened.focus();
        const row = parent.createDiv('metadata-property markdown-plus-property-draft-row');
        const commit = (name: string) =>
          this.perform(
            path,
            node
              ? { type: 'add', key: name, value: null }
              : { type: 'set', value: { [name]: null } },
            [...path, name],
          );
        const draft = this.keyInput(row.createDiv('metadata-property-key'), '', commit);
        draft.classList.add('markdown-plus-property-draft');
        row.createDiv('metadata-property-value');
        add.before(row);
        const used = new Set(
          node?.items.flatMap(({ key }) =>
            isScalar(key) && typeof key.value === 'string' ? [key.value.toLowerCase()] : [],
          ),
        );
        const names = this.controls
          .propertyNames?.()
          .filter(({ name }) => !used.has(name.toLowerCase()));
        const suggestions = names?.length
          ? new PropertyNameSuggest(this.app, draft, names)
          : undefined;
        this.suggestions = suggestions;
        if (suggestions) {
          const select = (name: string) => {
            draft.value = '';
            if (name) commit(name);
            suggestions.close();
            draft.blur();
            row.remove();
          };
          suggestions.onSelect(({ name }) => select(name));
          suggestions.scope.register(['Shift'], 'Enter', () => {
            select(draft.value.trim());
            return false;
          });
        }
        draft.addEventListener('blur', () => {
          if (this.suggestions === suggestions) this.suggestions = undefined;
          row.remove();
        });
        draft.focus();
      },
    );
  }

  private keyInput(parent: HTMLElement, label: string, commit: (key: string) => void) {
    const input = parent.createEl('input', {
      type: 'text',
      cls: 'metadata-property-key-input',
      value: label,
      attr: { 'aria-label': 'Property name', autocapitalize: 'none' },
    });
    const finish = () => {
      const name = input.value.trim();
      input.value = label;
      if (name && name !== label) commit(name);
    };
    input.onblur = finish;
    input.onkeydown = (event) => {
      if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        input.value = label;
        input.blur();
        parent.closest<HTMLElement>('[data-nested-path]')?.focus();
      } else finish();
    };
    return input;
  }

  private row(parent: HTMLElement, path: PropertyPath, node: Node | undefined) {
    const key = path.at(-1)!;
    const label = typeof key === 'number' ? 'Item ' + (key + 1) : key;
    const group = parent.createDiv('markdown-plus-property-node');
    const row = group.createDiv({
      cls: 'metadata-property',
      attr: {
        'data-nested-path': JSON.stringify(path),
        tabindex: '0',
        role: 'group',
        'aria-label': typeof key === 'string' ? 'Property ' + label : label,
      },
    });
    const name = row.createDiv('metadata-property-key');
    const value = row.createDiv('metadata-property-value');
    const native = nativeValue(node, this.controls.infer);
    const structure = !native && (isMap(node) || isSeq(node)) ? node : undefined;
    let currentType = native?.[0];
    let savedType = currentType;
    let manualType = false;
    let currentValue = native?.[1];
    const icon = name.createSpan({
      cls: 'metadata-property-icon',
      attr: { role: 'button', 'aria-label': 'Property type for ' + label },
    });
    setIcon(icon, isSeq(structure) ? 'list' : structure ? 'braces' : 'file-question');
    const renderValue = (type: NativePropertyType, initial: unknown) => {
      currentType = type;
      setIcon(icon, this.controls.types.get(type)?.icon ?? 'file-question');
      value.dataset.propertyType = type;
      value.empty();
      let previous = initial;
      const control = this.controls.render(
        value,
        type,
        initial,
        label,
        (next) => {
          if (
            !value.isConnected ||
            currentType !== type ||
            next === previous ||
            (next === '' && previous === null)
          )
            return;
          previous = next;
          currentValue = next;
          savedType = type;
          const timestamp =
            (type === 'date' || type === 'datetime') && typeof next === 'string' && !!next;
          this.perform(path, {
            type: 'set',
            value: next,
            ...(timestamp ? { timestamp: true } : {}),
          });
        },
        () => row.focus(),
      );
      if (control) this.rendered.set(value, control);
      return control;
    };
    const menu = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const menu = propertyMenu(row);
      propertyTypeItem(menu, (item) =>
        item
          .setTitle(nativeText('plugins.properties.optAutomatic', 'Automatic'))
          .setIcon('lucide-loader')
          .setChecked(!manualType)
          .onClick(() => {
            if (!manualType || !savedType) return;
            manualType = false;
            renderValue(savedType, currentValue)?.focus?.();
          }),
      );
      const addNested = () => {
        const empty =
          currentValue === '' ||
          currentValue === null ||
          (Array.isArray(currentValue) && !currentValue.length);
        if (structure || (native && empty))
          propertyTypeItem(menu, (item) =>
            item
              .setTitle('Nested')
              .setIcon('lucide-braces')
              .onClick(() => {
                if (!structure) this.perform(path, { type: 'set', value: {} }, path);
              }),
          );
      };
      if (native) {
        for (const [type, spec] of this.controls.types) {
          propertyTypeItem(menu, (item) =>
            item
              .setTitle(spec.name)
              .setIcon(spec.icon)
              .setChecked(manualType && type === currentType)
              .onClick(() => {
                manualType = true;
                if (type === currentType) return;
                renderValue(type, type === savedType ? currentValue : null)?.focus?.();
              }),
          );
          if (type === 'multitext') addNested();
        }
      }
      if (!native || !this.controls.types.has('multitext')) addNested();
      const editable = 'input:not([type=checkbox]),[contenteditable=true]';
      const focused = row.ownerDocument.activeElement;
      addPropertyClipboard(
        menu,
        row,
        row.contains(focused) && focused?.matches(editable)
          ? (focused as HTMLElement)
          : (value.querySelector<HTMLElement>(editable) ?? name.querySelector(editable)),
      );
      menu.addItem((item) =>
        item
          .setTitle(nativeText('interface.menu.remove', 'Remove'))
          .setSection('danger')
          .setIcon('lucide-trash-2')
          .setWarning(true)
          .onClick(() => this.perform(path, { type: 'remove' })),
      );
      if (event.type === 'click' && event.detail === 0) {
        const rect = icon.getBoundingClientRect();
        menu.showAtPosition({ x: rect.left, y: rect.bottom }, icon.ownerDocument);
      } else menu.showAtMouseEvent(event);
    };
    icon.onmousedown = (event) => {
      if (row.contains(row.ownerDocument.activeElement)) event.preventDefault();
    };
    icon.onclick = menu;
    icon.oncontextmenu = menu;
    if (typeof key === 'string')
      this.keyInput(name, label, (name) =>
        this.perform(path, { type: 'rename', key: name }, [...path.slice(0, -1), name]),
      );
    else name.createSpan({ cls: 'markdown-plus-property-index', text: label });

    if (structure) {
      const body = group.createDiv('markdown-plus-property-children');
      this.disclosure(value, body, path, structure);
      this.children(body, structure, path);
    } else if (native && this.controls.types.has(native[0])) renderValue(...native);
    else if (isScalar(node)) value.setText(node.source ?? String(node.value));
    else if (isAlias(node)) value.setText('*' + node.source);
  }
}
