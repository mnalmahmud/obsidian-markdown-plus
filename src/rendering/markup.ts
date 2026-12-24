import { type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
} from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';
import { PresentationPatch } from './patch';
import { editorAnalysis } from './analysis';
import type { FeatureFlags } from '../core/features';
import type { DocumentModel, Markup, Span } from '../core/types';
import type { Attributes } from '../features/attributes/parse';
import { editorReference } from '../obsidian/navigation';

interface Host {
  settings?: { features: FeatureFlags };
  analyze(source: string): DocumentModel;
}
type ResolveReference = (view: EditorView, target: number) => ReturnType<typeof editorReference>;

class TextPresentation extends WidgetType {
  constructor(
    readonly text: string,
    readonly target?: number,
    readonly links?: Markup['links'],
    readonly localize = true,
    readonly resolveReference?: ResolveReference,
  ) {
    super();
  }
  eq(other: TextPresentation) {
    return (
      this.text === other.text &&
      this.target === other.target &&
      JSON.stringify(this.links) === JSON.stringify(other.links) &&
      this.localize === other.localize
    );
  }
  toDOM(view: EditorView) {
    const el = view.dom.ownerDocument.createElement('span');
    const reference = (label: string, target: number, className: string) => {
      const anchor = el.ownerDocument.createElement('a');
      anchor.className = className;
      anchor.textContent = label;
      anchor.href = '#';
      const accepts = (event: MouseEvent) =>
        event.button === 1 ||
        (event.button === 0 &&
          (event.ctrlKey || event.metaKey || (!event.shiftKey && !event.altKey)));
      const activatesFallback = (event: MouseEvent) =>
        event.button === 0 && (event.ctrlKey || event.metaKey || event.detail === 0);
      anchor.addEventListener('mousedown', (event) => {
        if (!accepts(event)) return;
        if (!event.ctrlKey && !event.metaKey && !this.resolveReference?.(view, target)) return;
        // Keep the widget mounted until the pointer releases over the link.
        event.preventDefault();
        event.stopPropagation();
      });
      const activate = (event: MouseEvent) => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        if (!accepts(event)) return;
        const native = this.resolveReference?.(view, target);
        if (native) {
          event.stopPropagation();
          native.open(event);
        } else if (activatesFallback(event) && target <= view.state.doc.length) {
          event.stopPropagation();
          view.focus();
          view.dispatch({
            selection: { anchor: target },
            effects: EditorView.scrollIntoView(target, { y: 'center' }),
          });
        }
      };
      anchor.addEventListener('click', activate);
      anchor.addEventListener('auxclick', activate);
      anchor.addEventListener('mouseenter', (event) =>
        this.resolveReference?.(view, target)?.preview(event, anchor),
      );
      return anchor;
    };
    if (this.links) {
      this.links.forEach((link, index) => {
        if (index) el.append(link.separator ?? '; ');
        el.append(
          reference(
            this.localize ? link.text : link.plainText,
            link.target,
            'extended-markdown-reference',
          ),
        );
      });
      return el;
    }
    if (this.target !== undefined)
      return reference(this.text, this.target, 'extended-markdown-text');
    el.textContent = this.text;
    el.className = 'extended-markdown-text';
    return el;
  }
  ignoreEvent() {
    return false;
  }
}
export function createMarkupExtension(host: Host, report: (message: string) => void): Extension {
  const analysis = editorAnalysis(host);
  const resolveReference: ResolveReference = (view, target) => {
    const document = analysis.current(view.state);
    return document && editorReference(view, document, target, report);
  };
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      private widgetPatches = new Map<
        HTMLElement,
        { attributes: Attributes; patch: PresentationPatch }
      >();
      private active = true;
      constructor(readonly view: EditorView) {
        this.build();
      }
      update() {
        this.build();
      }
      destroy() {
        this.active = false;
        for (const { patch } of this.widgetPatches.values()) patch.restore();
        this.widgetPatches.clear();
      }
      private widgets() {
        const view = this.view;
        view.requestMeasure({
          key: this,
          read: () => {
            if (!this.active || !view.state.field(editorLivePreviewField, false) || view.composing)
              return [];
            const marks = (view.state.field(analysis.field).document?.markup ?? []).filter(
              (mark) =>
                mark.element &&
                host.settings?.features[mark.feature] !== false &&
                host.settings?.features.attributes !== false &&
                Object.keys(mark.attributes).length,
            );
            if (!marks.length) return [];
            return [
              ...view.contentDOM.querySelectorAll<HTMLElement>('.internal-embed, .cm-table-widget'),
            ].flatMap((widget) => {
              const owner = widget.parentElement?.closest(
                '.internal-embed, .extended-markdown-block-preview',
              );
              if (owner && view.contentDOM.contains(owner)) return [];
              const position = view.posAtDOM(widget);
              const isTable = widget.classList.contains('cm-table-widget');
              const element = isTable ? widget.querySelector('table') : widget;
              const mark = marks.find((mark) =>
                isTable
                  ? mark.element === 'table' &&
                    mark.tableStart !== undefined &&
                    view.state.doc.lineAt(mark.tableStart).from ===
                      view.state.doc.lineAt(position).from
                  : mark.element === 'embed' && mark.from <= position && mark.to >= position,
              );
              return mark && element ? [{ element, attributes: mark.attributes }] : [];
            });
          },
          write: (embeds) => {
            const active = new Set(embeds.map(({ element }) => element));
            for (const [element, entry] of this.widgetPatches)
              if (!active.has(element)) {
                entry.patch.restore();
                this.widgetPatches.delete(element);
              }
            for (const { element, attributes } of embeds) {
              const previous = this.widgetPatches.get(element);
              if (previous?.attributes === attributes) continue;
              previous?.patch.restore();
              const patch = new PresentationPatch();
              for (const [name, value] of Object.entries(attributes)) {
                if (name === 'className') {
                  const added = value
                    .split(/\s+/)
                    .filter((token) => token && !element.classList.contains(token));
                  if (added.length) {
                    element.classList.add(...added);
                    patch.cleanup(() => element.classList.remove(...added));
                  }
                } else if (['lang', 'dir', 'title'].includes(name))
                  patch.attribute(element, name, value);
              }
              this.widgetPatches.set(element, { attributes, patch });
            }
          },
        });
      }
      build() {
        this.widgets();
        const view = this.view;
        if (!view.state.field(editorLivePreviewField, false) || view.composing) {
          this.decorations = Decoration.none;
          return;
        }
        const output: Range<Decoration>[] = [],
          selection = view.state.selection.ranges;
        const touched = (span: Span) =>
          selection.some(
            (s) =>
              s.from <= view.state.doc.lineAt(span.to).to &&
              s.to >= view.state.doc.lineAt(span.from).from,
          );
        for (const markup of view.state.field(analysis.field).document?.markup ?? []) {
          if (markup.preview) continue;
          if (host.settings?.features[markup.feature] === false) continue;
          if (!view.visibleRanges.some((r) => r.from <= markup.to && r.to >= markup.from)) continue;
          const attributes = Object.fromEntries(
            Object.entries(markup.attributes)
              .filter(
                ([key]) =>
                  key !== 'id' &&
                  key !== 'hidden' &&
                  key !== 'number' &&
                  key !== 'label' &&
                  (markup.kind === 'inline' || ['className', 'lang', 'dir', 'title'].includes(key)),
              )
              .map(([key, value]) => [key === 'className' ? 'class' : key, value]),
          );
          if (markup.prefix !== undefined) {
            if (!touched(markup))
              output.push(
                Decoration.widget({
                  widget: new TextPresentation(
                    host.settings?.features.localization === false
                      ? markup.plainPrefix!
                      : markup.prefix,
                  ),
                  side: -1,
                }).range(markup.from),
              );
            continue;
          }
          if (markup.text !== undefined) {
            if (
              !touched(markup) &&
              view.state.doc.lineAt(markup.from).number === view.state.doc.lineAt(markup.to).number
            )
              output.push(
                Decoration.replace({
                  widget: new TextPresentation(
                    host.settings?.features.localization === false
                      ? (markup.plainText ?? markup.text)
                      : markup.text,
                    markup.target,
                    markup.links,
                    host.settings?.features.localization !== false,
                    resolveReference,
                  ),
                }).range(markup.from, markup.to),
              );
            continue;
          }
          if (markup.kind === 'inline') {
            if (markup.from < markup.to)
              output.push(
                Decoration.mark({ attributes, tagName: markup.tag ?? 'span' }).range(
                  markup.from,
                  markup.to,
                ),
              );
          } else {
            const first = view.state.doc.lineAt(markup.from).number,
              last = view.state.doc.lineAt(markup.to).number;
            for (let n = first; n <= last; n++) {
              const line = view.state.doc.line(n);
              if (view.visibleRanges.some((r) => r.from <= line.to && r.to >= line.from))
                output.push(Decoration.line({ attributes }).range(line.from));
            }
          }
          if (touched(markup) || markup.hidden.some(touched)) continue;
          for (const hidden of markup.hidden) {
            for (
              let n = view.state.doc.lineAt(hidden.from).number;
              n <= view.state.doc.lineAt(hidden.to).number;
              n++
            ) {
              const line = view.state.doc.line(n),
                from = Math.max(line.from, hidden.from),
                to = Math.min(line.to, hidden.to);
              if (from < to) output.push(Decoration.replace({}).range(from, to));
            }
          }
        }
        this.decorations = Decoration.set(output, true);
      }
    },
    {
      decorations: (value) => value.decorations,
      eventHandlers: {
        compositionstart() {
          this.decorations = Decoration.none;
        },
        compositionend() {
          this.view.requestMeasure({ read: () => null, write: () => this.build() });
        },
      },
    },
  );
  return [analysis.extension, plugin];
}
