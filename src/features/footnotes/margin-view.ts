import type { Extension, Range } from '@codemirror/state';
import {
  Decoration,
  type EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { Component, editorInfoField, editorLivePreviewField } from 'obsidian';
import type { DocumentModel, FootnoteModel, FootnoteReference } from '../../core/types';
import { editorAnalysis } from '../../view/analysis';
import type { FeatureHost, ReadingContext } from '../../view/feature';

const viewClass = 'markdown-plus-margin-notes';

const hasMargin = (document: DocumentModel) =>
  document.footnotes.some((note) => note.references.some((reference) => reference.margin));

const numberElement = (text: string) => createSpan({ cls: 'markdown-plus-margin-number', text });

/** Make room for the whole view. Its parts cannot: Obsidian adds them only as the view scrolls. */
export function reserveMargins(host: FeatureHost): void {
  const update = (path?: string) => {
    for (const view of host.vault.views(path))
      host.documents
        .prepare(view.getViewData())
        .then((document) =>
          view.containerEl.classList.toggle(viewClass, host.ready && hasMargin(document)),
        )
        .catch((error) => host.reportAnalysisError(error));
  };
  const { metadataCache, workspace } = host.app;
  host.registerEvent(workspace.on('layout-change', () => update()));
  host.registerEvent(workspace.on('file-open', () => update()));
  host.registerEvent(metadataCache.on('changed', (file) => update(file.path)));
  host.register(() => {
    for (const view of host.vault.views()) view.containerEl.classList.remove(viewClass);
  });
}

export function presentMarginNotes({ root, binding, registry, patch }: ReadingContext): void {
  const embed = root.closest('.internal-embed');
  for (const note of root.querySelectorAll<HTMLElement>('.markdown-plus-margin-note')) {
    if (note.closest('.internal-embed') !== embed) continue;
    let reference = note.previousElementSibling;
    while (reference && !reference.matches('.footnote-ref, .footnote-link'))
      reference = reference.previousElementSibling;
    const link = reference?.querySelector('a') ?? reference,
      ordinal = Number(/#fn-(\d+)/.exec(link?.getAttribute('href') ?? '')?.[1]),
      footnote = ordinal && binding.footnote(ordinal, link!.getAttribute('data-footref'));
    if (!footnote) continue;
    const number = numberElement(registry.format(footnote.ordinal, footnote.context.system).text);
    note.prepend(number);
    patch.inserted(number);
    // Printed pages have no width to ask for, so the page makes room when it has notes.
    const page = note.closest('.print > .markdown-preview-view');
    if (page) patch.attribute(page, 'data-markdown-plus-margin', '');
  }
  for (const source of root.querySelectorAll('.markdown-plus-margin-source')) {
    if (source.closest('.internal-embed') !== embed) continue;
    const hidden = source.matches('.markdown-plus-margin-only') ? '.footnotes' : 'li',
      owner = source.closest(hidden);
    if (owner) patch.attribute(owner, 'data-markdown-plus-in-margin', '');
  }
}

class MarginWidget extends WidgetType {
  constructor(
    private readonly host: FeatureHost,
    private readonly document: DocumentModel,
    private readonly reference: FootnoteReference,
    private readonly number: string,
    private readonly text: string,
  ) {
    super();
  }
  eq(other: MarginWidget) {
    return (
      this.text === other.text &&
      this.number === other.number &&
      this.document.environment === other.document.environment
    );
  }
  toDOM(view: EditorView) {
    const element = createSpan({
      cls: 'markdown-plus-margin-note markdown-rendered',
      attr: { role: 'note' },
    });
    this.render(view, element);
    return element;
  }
  updateDOM(element: HTMLElement, view: EditorView) {
    this.render(view, element);
    return true;
  }
  /** The old text stays until the new text is ready, so that lower notes do not jump. */
  private render(view: EditorView, element: HTMLElement) {
    const path = view.state.field(editorInfoField, false)?.file?.path;
    if (!path) return;
    const component = new Component(),
      content = createDiv();
    components.get(element)?.unload();
    components.set(element, component);
    component.load();
    this.host
      .renderFootnote(this.document, this.reference, content, path, component)
      .then((rendered) => {
        if (rendered && components.get(element) === component)
          element.replaceChildren(numberElement(this.number), ...content.childNodes);
      })
      .catch((error) => this.host.reportBlockError(error));
  }
  destroy(element: HTMLElement) {
    components.get(element)?.unload();
    components.delete(element);
  }
  ignoreEvent() {
    return true;
  }
}
const components = new WeakMap<HTMLElement, Component>();

export function marginEditor(host: FeatureHost): Extension {
  const analysis = editorAnalysis(host);
  const noteText = (document: DocumentModel, note: FootnoteModel, reference: FootnoteReference) =>
    reference.inline
      ? document.source.slice(reference.from, reference.to)
      : (document.indexes.definitions.get(note.id)?.text ?? '');
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      private document?: DocumentModel;
      constructor(view: EditorView) {
        this.build(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged) this.decorations = this.decorations.map(update.changes);
        this.build(update.view);
      }
      build({ state }: EditorView) {
        if (!state.field(editorLivePreviewField, false)) {
          this.decorations = Decoration.none;
          this.document = undefined;
          return;
        }
        const document = analysis.current(state);
        // While the note is analyzed again, the notes stay beside their text.
        if (!document || document === this.document) return;
        this.document = document;
        const output: Range<Decoration>[] = [];
        for (const note of document.footnotes)
          for (const reference of note.references)
            if (reference.margin)
              output.push(
                Decoration.widget({
                  widget: new MarginWidget(
                    host,
                    document,
                    reference,
                    host.registry.format(note.ordinal, note.context.system).text,
                    noteText(document, note, reference),
                  ),
                  side: 1,
                }).range(reference.to),
              );
        this.decorations = Decoration.set(output, true);
      }
    },
    { decorations: (value) => value.decorations },
  );
  return [analysis.extension, plugin];
}
