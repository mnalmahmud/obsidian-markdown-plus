import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType } from '@codemirror/view';
import { editorInfoField, editorLivePreviewField, sanitizeHTMLToDom } from 'obsidian';
import type { DocumentModel } from '../../core/types';
import type { CitationResult } from '../../document/citations';
import { editorAnalysis } from '../../view/analysis';
import { citationContents } from './content';
import { createHover } from '../../view/hover';

interface Host {
  analyze(source: string): DocumentModel;
  formatCitations(document: DocumentModel): CitationResult | undefined;
}
class CitationWidget extends WidgetType {
  constructor(
    readonly html: string,
    readonly bibliography = false,
    readonly target?: string,
    readonly offset?: number,
  ) {
    super();
  }
  eq(other: CitationWidget) {
    return (
      this.html === other.html &&
      this.bibliography === other.bibliography &&
      this.target === other.target &&
      this.offset === other.offset
    );
  }
  toDOM(view: EditorView) {
    const element = view.dom.ownerDocument.createElement(this.bibliography ? 'div' : 'span');
    element.className = this.bibliography
      ? 'markdown-rendered extended-markdown-bibliography'
      : 'extended-markdown-citation';
    citationContents(element, this.html, this.target);
    const link = element.querySelector('a.extended-markdown-citation-link');
    link?.addEventListener('click', (event) => event.preventDefault());
    link?.addEventListener('mousedown', (event) => {
      const mouse = event as MouseEvent;
      if (this.offset === undefined || !(mouse.ctrlKey || mouse.metaKey)) return;
      mouse.preventDefault();
      view.focus();
      view.dispatch({
        selection: { anchor: this.offset },
        effects: EditorView.scrollIntoView(this.offset, { y: 'center' }),
      });
    });
    return element;
  }
  ignoreEvent(event: Event) {
    return (
      !!(event.target as Element).closest?.('a') &&
      (this.bibliography || (event instanceof MouseEvent && (event.ctrlKey || event.metaKey)))
    );
  }
}
export function citationEditor(host: Host): Extension {
  const analysis = editorAnalysis(host);
  const build = (state: EditorState, document: DocumentModel | undefined, composing: boolean) => {
    const output: Range<Decoration>[] = [],
      formatted = document && host.formatCitations(document);
    if (document && !composing && state.field(editorLivePreviewField, false) && formatted) {
      for (const citation of document.citations) {
        if (
          state.selection.ranges.some(
            (selection) => selection.from <= citation.to && selection.to >= citation.from,
          )
        )
          continue;
        if (citation.ordinal) {
          const author = formatted.authors['c' + citation.index];
          if (author)
            output.push(
              Decoration.widget({ side: -1, widget: new CitationWidget(author + ' ') }).range(
                citation.from,
              ),
            );
        } else {
          const html = formatted.clusters['c' + citation.index];
          if (html !== undefined)
            output.push(
              Decoration.replace({
                widget: new CitationWidget(
                  html,
                  false,
                  citation.items[0]?.id,
                  document.markup.find(
                    (markup) => markup.kind === 'container' && markup.attributes.id === 'refs',
                  )?.from ?? state.doc.length,
                ),
              }).range(citation.from, citation.to),
            );
        }
      }
      if (
        formatted.bibliography &&
        !document.markup.some(
          (markup) => markup.kind === 'container' && markup.attributes.id === 'refs',
        )
      )
        output.push(
          Decoration.widget({
            block: true,
            side: 1,
            widget: new CitationWidget(formatted.bibliography, true),
          }).range(state.doc.length),
        );
    }
    return { document, composing, decorations: Decoration.set(output, true) };
  };
  const field = StateField.define<ReturnType<typeof build>>({
    create(state) {
      const value = state.field(analysis.field);
      return build(state, value.document, value.composing);
    },
    update(previous, tr) {
      const value = tr.state.field(analysis.field);
      if (value === tr.startState.field(analysis.field, false) && !tr.selection) return previous;
      return build(tr.state, value.document, value.composing);
    },
    provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
  });
  const composing = ViewPlugin.fromClass(
    class {
      stopped = false;
      readonly popovers = new Set<() => void>();
      constructor(readonly view: EditorView) {}
      hover(event: MouseEvent) {
        const view = this.view;
        const target = (event.target as Element).closest?.<HTMLElement>(
          '.extended-markdown-citation',
        );
        if (!target || target.contains(event.relatedTarget as Node)) return false;
        const info = view.state.field(editorInfoField, false);
        const model = analysis.current(view.state);
        if (!info || !model) return false;
        const from = view.posAtDOM(target),
          citation = model.citations.find((c) => c.from <= from && c.to >= from),
          result = host.formatCitations(model);
        if (!citation || !result?.entries) return false;
        const hover = createHover(info, target);
        if (!hover) return false;
        this.popovers.add(hover.close);
        hover.popover.register(() => this.popovers.delete(hover.close));
        hover.popover.load();
        const body = hover.popover.hoverEl.createDiv({
          cls: 'markdown-rendered csl-bib-body extended-markdown-citation-preview',
        });
        for (const item of citation.items) {
          const html = result.entries[item.id];
          if (html) body.append(sanitizeHTMLToDom(html));
        }
        return false;
      }
      destroy() {
        this.stopped = true;
        for (const close of [...this.popovers]) close();
      }
    },
    {
      eventHandlers: {
        mouseover(event) {
          return this.hover(event);
        },
      },
    },
  );
  return [analysis.extension, field, composing];
}
