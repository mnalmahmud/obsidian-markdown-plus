import { Prec, StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
} from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';
import type { Span, DocumentModel } from '../core/types';
import type { NumberingRegistry } from '../core/registry';
import type { FeatureFlags } from '../core/features';
import { directionOf } from '../core/context';
import { contentDirection } from './direction';
import { listLabel } from '../features/lists/format';

import { editorAnalysis, refreshExtendedMarkdown } from './analysis';
export { refreshExtendedMarkdown } from './analysis';
interface EditorHost {
  settings?: { features: FeatureFlags };
  registry: NumberingRegistry;
  analyze(source: string): DocumentModel;
  hoverFootnote?(view: EditorView, target: HTMLElement, offset: number, event: MouseEvent): void;
  editorViewChanged?(view: EditorView, added: boolean): void;
}
interface Marker extends Span {
  text: string;
  kind: 'list' | 'footnote' | 'definition' | 'fence';
  target?: number;
  source: string;
  dir?: string;
  inline?: boolean;
}
function intersects(a: Span, b: Span): boolean {
  return a.from <= b.to && a.to >= b.from;
}
class OrdinalWidget extends WidgetType {
  constructor(
    readonly marker: Marker,
    private readonly host: EditorHost,
  ) {
    super();
  }
  eq(other: OrdinalWidget): boolean {
    return (
      this.marker.text === other.marker.text &&
      this.marker.source === other.marker.source &&
      this.marker.kind === other.marker.kind &&
      this.marker.target === other.marker.target &&
      this.marker.from === other.marker.from
    );
  }
  toDOM(view: EditorView): HTMLElement {
    const el = view.dom.ownerDocument.createElement(
      this.marker.kind === 'footnote' ? 'sup' : 'span',
    );
    el.className = `extended-markdown-editor-${this.marker.kind}`;
    el.textContent = this.marker.text;
    if (this.marker.kind === 'list') el.title = this.marker.source;
    if (this.marker.kind === 'footnote' || this.marker.kind === 'definition')
      el.addEventListener('mouseenter', (event) =>
        this.host.hoverFootnote?.(view, el, this.marker.from, event),
      );
    // Replacement text remains accessible once. List semantics remain owned by
    // CodeMirror/Obsidian; widgets add no duplicate labels or tab stops.
    if (this.marker.kind !== 'list' && this.marker.target !== undefined) {
      el.setAttribute('role', 'link');
      el.addEventListener('mousedown', (event) => {
        if (!(
          event.ctrlKey ||
          event.metaKey ||
          (this.marker.inline && this.host.settings?.features.footnotes !== false)
        ))
          return;
        event.preventDefault();
        event.stopPropagation();
        view.focus();
        view.dispatch({
          selection: { anchor: this.marker.target! },
          effects: EditorView.scrollIntoView(this.marker.target!, { y: 'center' }),
        });
      });
    }
    return el;
  }
  ignoreEvent(): boolean {
    return false;
  }
}
export function createEditorExtension(host: EditorHost): Extension {
  const analysis = editorAnalysis(host);
  const live = (state: EditorState) => state.field(editorLivePreviewField, false) === true;
  const semantic = StateField.define<{ markers: Marker[]; enabled: boolean }>({
    create(state) {
      return derive(state);
    },
    update(previous, tr) {
      return tr.state.field(analysis.field) !== tr.startState.field(analysis.field, false) ||
        previous.enabled !== live(tr.state) ||
        tr.effects.some((e) => e.is(refreshExtendedMarkdown))
        ? derive(tr.state)
        : previous;
    },
  });
  function derive(state: EditorState) {
    const enabled = live(state);
    if (!enabled) return { markers: [], enabled };
    const model = state.field(analysis.field).document;
    if (!model) return { markers: [], enabled };
    const source = model.source;
    // Editor source is authoritative, including unsaved/deleted frontmatter.
    // The metadata cache may still describe the previous saved version.
    const definitions = new Map(model.definitions.map((d) => [d.id, d.text])),
      markers: Marker[] = [];
    const localize = host.settings?.features.localization !== false;
    for (const list of model.lists) {
      if (!localize && !list.numbering) continue;
      for (const item of list.items) {
        markers.push({
          ...item.marker,
          text: listLabel(
            item.ordinal,
            list.numbering,
            host.registry,
            localize ? list.context.system : 'latn',
            localize && list.context.forced,
          ),
          kind: 'list',
          dir: list.context.dir,
          source: source.slice(item.marker.from, item.marker.to),
        });
      }
    }
    const noteDirection = model.metadata.dir === 'auto' ? undefined : model.metadata.dir;
    if (
      host.settings?.features.localization !== false ||
      host.settings?.features.footnotes !== false
    )
      for (const footnote of model.footnotes) {
        const f = host.registry.format(
          footnote.ordinal,
          host.settings?.features.localization === false ? 'latn' : footnote.context.system,
        );
        for (const ref of footnote.references)
          markers.push({
            ...ref,
            text: `[${host.registry.formatReference(footnote.ordinal, ref.occurrence, host.settings?.features.localization === false ? 'latn' : footnote.context.system)}]`,
            kind: 'footnote',
            target: footnote.definition?.from ?? (ref.inline ? ref.from + 2 : undefined),
            inline: ref.inline,
            source: source.slice(ref.from, ref.to),
          });
        if (footnote.definition)
          markers.push({
            // Obsidian owns the hidden [^ and ]: ranges. Replace the label only.
            from: footnote.definition.from + 2,
            to: footnote.definition.to - 2,
            text: f.text,
            dir: noteDirection ?? directionOf(definitions.get(footnote.id) ?? ''),
            kind: 'definition',
            target: footnote.references[0]?.from,
            source: source.slice(footnote.definition.from + 2, footnote.definition.to - 2),
          });
      }
    for (const fence of model.divs.flatMap((div) =>
      div.closing ? [div.opening, div.closing] : [div.opening],
    ))
      markers.push({
        ...fence,
        kind: 'fence',
        text: '',
        source: source.slice(fence.from, fence.to),
      });
    markers.sort((a, b) => a.from - b.from || a.to - b.to);
    return { markers, enabled };
  }
  const ownDecorations = (view: EditorView): DecorationSet =>
    view.plugin(plugin)?.decorations ?? Decoration.none;
  const ownDirections = (view: EditorView): DecorationSet =>
    view.plugin(plugin)?.directions ?? Decoration.none;
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      directions: DecorationSet = Decoration.none;
      constructor(readonly view: EditorView) {
        host.editorViewChanged?.(view, true);
        this.updateDecorations();
      }
      destroy() {
        host.editorViewChanged?.(this.view, false);
      }
      update() {
        this.updateDecorations();
      }
      updateDecorations() {
        const { view } = this;
        if (!live(view.state) || view.state.field(analysis.field).composing) {
          this.decorations = this.directions = Decoration.none;
          return;
        }
        const { markers } = view.state.field(semantic),
          ranges = view.visibleRanges,
          selection = view.state.selection.ranges;
        const decorations: Range<Decoration>[] = [],
          directions: Range<Decoration>[] = [],
          directionLines = new Set<number>();
        const min = ranges[0]?.from ?? 0,
          max = ranges.at(-1)?.to ?? 0;
        const occupied: (Span & { widget: boolean })[] = [];
        for (const provider of view.state.facet(EditorView.decorations)) {
          if (provider === ownDecorations || provider === ownDirections) continue;
          try {
            const external = typeof provider === 'function' ? provider(view) : provider;
            external.between(min, max, (from, to, value) => {
              if (
                value.point &&
                (from < to || value.spec.widget) &&
                !(value.spec.widget instanceof OrdinalWidget)
              )
                occupied.push({ from, to, widget: !!value.spec.widget });
            });
          } catch {
            host.registry.diagnostics.add(
              'An editor decoration provider could not be inspected; check plugin compatibility.',
            );
          }
        }
        // Binary search avoids scanning every preceding marker on each cursor move.
        let lo = 0,
          hi = markers.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (markers[mid].to < min) lo = mid + 1;
          else hi = mid;
        }
        let lastEnd = -1;
        const existingDirection = contentDirection(view.contentDOM, view.contentDOM);
        for (let i = lo; i < markers.length && markers[i].from <= max; i++) {
          const marker = markers[i];
          if (marker.from < lastEnd || !ranges.some((r) => intersects(marker, r))) continue;
          if (
            occupied.some((span) => {
              const overlaps = span.from < marker.to && span.to > marker.from;
              const syntaxOnly =
                marker.kind === 'footnote' &&
                !span.widget &&
                span.from >= marker.from &&
                span.to <= marker.to;
              return overlaps && !syntaxOnly;
            })
          )
            continue;
          const line = view.state.doc.lineAt(marker.from);
          if (
            marker.dir &&
            !directionLines.has(line.from) &&
            existingDirection !== 'ltr' &&
            existingDirection !== 'rtl'
          ) {
            directions.push(Decoration.line({ attributes: { dir: marker.dir } }).range(line.from));
            directionLines.add(line.from);
          }
          // Reveal a complete source marker whenever a cursor or selection touches
          // its line; this includes mouse navigation, deletion and keyboard editing.
          if (selection.some((s) => intersects({ from: line.from, to: line.to }, s))) continue;
          decorations.push(
            Decoration.replace(
              marker.kind === 'fence' ? {} : { widget: new OrdinalWidget(marker, host) },
            ).range(marker.from, marker.to),
          );
          lastEnd = marker.to;
        }
        this.decorations = Decoration.set(decorations, true);
        this.directions = Decoration.set(directions, true);
      }
    },
    {
      eventHandlers: {
        compositionstart() {
          this.decorations = this.directions = Decoration.none;
        },
        compositionend() {
          this.view.requestMeasure({ read: () => null, write: () => this.updateDecorations() });
        },
      },
    },
  );
  return [
    analysis.extension,
    semantic,
    Prec.lowest(plugin),
    Prec.high(EditorView.decorations.of(ownDecorations)),
    Prec.lowest(EditorView.decorations.of(ownDirections)),
  ];
}
