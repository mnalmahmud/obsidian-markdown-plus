import { Prec, StateField, type Extension, type Range, type EditorState } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { Component, editorInfoField, editorLivePreviewField } from 'obsidian';
import type { DocumentModel, BlockPlan, PreparedBlock } from '../core/types';
import { editorAnalysis, refreshExtendedMarkdown } from '../view/analysis';
import { preservesPresentation, type ProseChange } from '../document/changes';

interface Host {
  analyze(source: string): DocumentModel;
  renderBlock(
    view: EditorView,
    element: HTMLElement,
    markup: BlockPlan,
    document: DocumentModel,
    component: Component,
  ): Promise<void>;
  reportBlockError(error: unknown): void;
}
const lifetimes = new WeakMap<HTMLElement, { component: Component; observer: ResizeObserver }>();
class BlockPresentation extends WidgetType {
  constructor(
    readonly host: Host,
    readonly prepared: PreparedBlock,
    readonly document: DocumentModel,
    readonly path: string,
  ) {
    super();
  }
  get markup() {
    return this.prepared.markup;
  }
  eq(other: BlockPresentation) {
    return (
      this.prepared.signature === other.prepared.signature &&
      this.prepared.dependencies === other.prepared.dependencies &&
      this.path === other.path
    );
  }
  toDOM(view: EditorView): HTMLElement {
    const root = view.dom.ownerDocument.createElement('div');
    root.className = 'markdown-rendered extended-markdown-block-preview';
    const component = new Component();
    component.load();
    const observer = new ResizeObserver(() => view.requestMeasure());
    observer.observe(root);
    lifetimes.set(root, { component, observer });
    void this.host
      .renderBlock(view, root, this.markup, this.document, component)
      .then(() => view.requestMeasure())
      .catch((error) => {
        if (lifetimes.get(root)?.component !== component) return;
        root.textContent = view.state.doc.sliceString(this.markup.from, this.markup.to);
        root.classList.add('extended-markdown-block-source');
        this.host.reportBlockError(error);
      });
    return root;
  }
  ignoreEvent(event: Event) {
    return !!(event.target as Element).closest?.('a,button,input,select,textarea');
  }
  destroy(dom: HTMLElement) {
    const owner = lifetimes.get(dom);
    owner?.observer.disconnect();
    owner?.component.unload();
    lifetimes.delete(dom);
  }
}
export function createBlockExtension(host: Host): Extension {
  const analysis = editorAnalysis(host);
  const templates = new WeakMap<DocumentModel, Map<string, readonly Range<Decoration>[]>>();
  const build = (state: EditorState, model: DocumentModel | undefined, composing: boolean) => {
    const decorations: Range<Decoration>[] = [],
      path = state.field(editorInfoField, false)?.file?.path ?? '';
    if (model && !composing && state.field(editorLivePreviewField, false)) {
      let paths = templates.get(model);
      if (!paths) templates.set(model, (paths = new Map()));
      let candidates = paths.get(path);
      if (!candidates) {
        candidates = model.blocks
          .filter(({ markup }) => !markup.nativeTableCells)
          .map((prepared) => {
            const widget = new BlockPresentation(host, prepared, model, path);
            const to = state.doc.lineAt(prepared.markup.to).to;
            return prepared.markup.previewAfter
              ? Decoration.widget({ block: true, side: 1, widget }).range(to)
              : Decoration.replace({ block: true, widget }).range(
                  state.doc.lineAt(prepared.markup.from).from,
                  to,
                );
          });
        paths.set(path, candidates);
      }
      for (const candidate of candidates) {
        const { from, to } = candidate;
        if (
          state.selection.ranges.some((selection) => selection.from <= to && selection.to >= from)
        )
          continue;
        if (decorations.some((d) => d.from <= from && d.to >= to)) continue;
        decorations.push(candidate);
      }
    }
    return {
      model,
      composing,
      presentationCurrent: !composing && !!model,
      decorations: Decoration.set(decorations, true),
    };
  };
  const field = StateField.define<ReturnType<typeof build>>({
    create(state) {
      const value = state.field(analysis.field);
      return build(state, value.document, value.composing);
    },
    update(previous, tr) {
      const value = tr.state.field(analysis.field);
      if (value === tr.startState.field(analysis.field, false) && !tr.selection) return previous;
      if (!value.document && !value.composing && tr.state.field(editorLivePreviewField, false)) {
        const refreshed = tr.effects.some((effect) => effect.is(refreshExtendedMarkdown));
        let plain = true;
        const lines: Omit<ProseChange, 'after'>[] = [];
        tr.changes.iterChanges((from, to, _a, _b, inserted) => {
          const line = tr.startState.doc.lineAt(from);
          if (
            line.number !== tr.startState.doc.lineAt(to).number ||
            /[\r\n]/.test(inserted.toString())
          )
            plain = false;
          lines.push({ from, line: line.number, before: line.text });
        });
        const presentationCurrent =
          previous.presentationCurrent &&
          !refreshed &&
          (!tr.docChanged ||
            (plain &&
              preservesPresentation(
                previous.model,
                lines.map((line) => ({ ...line, after: tr.newDoc.line(line.line).text })),
              )));
        return {
          model: previous.model,
          composing: false,
          presentationCurrent,
          decorations: presentationCurrent
            ? previous.decorations.map(tr.changes).update({
                filter: (from, to) =>
                  !tr.state.selection.ranges.some(
                    (selection) => selection.from <= to && selection.to >= from,
                  ),
              })
            : Decoration.none,
        };
      }
      return build(tr.state, value.document, value.composing);
    },
    provide: (field) =>
      Prec.highest(EditorView.decorations.from(field, (value) => value.decorations)),
  });
  return [analysis.extension, field];
}
