import { editorInfoField, type Component } from 'obsidian';
import { EditorView } from '@codemirror/view';
import type { DocumentModel, BlockPlan } from '../core/types';
import type { DocumentService } from '../document/service';
import type { RenderedDocuments } from './controller';
import { RenderBinding } from '../document/binding';

interface Host {
  documents: DocumentService;
  editorDocument(view: EditorView): DocumentModel;
  reading: RenderedDocuments;
  active(): boolean;
  hoverFootnote(view: EditorView, target: HTMLElement, offset: number, event: MouseEvent): void;
}
/** Bind cached document output to this widget lifetime; native compilation belongs to the document. */
export async function renderBlock(
  host: Host,
  view: EditorView,
  element: HTMLElement,
  markup: BlockPlan,
  document: DocumentModel,
  component: Component,
  events = element,
): Promise<void> {
  const file = view.state.field(editorInfoField, false)?.file;
  if (!file || !host.active()) return;
  let cancelled = false;
  component.register(() => {
    cancelled = true;
  });
  if (document.metadata.lang) element.lang = document.metadata.lang;
  if (document.metadata.dir) element.dir = document.metadata.dir;
  const compiled = host.documents.renderBlock(document, markup);
  // With its body tag, the parser also keeps elements that belong in a head where they are.
  const { body } = new DOMParser().parseFromString('<body>' + compiled.html, 'text/html');
  for (const child of [...body.children])
    if (child.matches('.footnotes, pre.frontmatter')) child.remove();
  const reference = (target: EventTarget | null) => {
    const anchor = (target as Element)?.closest?.<HTMLElement>('[data-markdown-plus-footnote]');
    if (!anchor || anchor.closest('.internal-embed') !== events.closest('.internal-embed')) return;
    const current = host.editorDocument(view),
      footnote = current.footnotes.find((f) => f.id === anchor.dataset.markdownPlusFootnote),
      ref = footnote?.references.find(
        (r) => r.occurrence === Number(anchor.dataset.markdownPlusOccurrence),
      );
    return footnote && ref ? { anchor, footnote, ref } : undefined;
  };
  const hover = (event: MouseEvent) => {
    const bound = reference(event.target);
    if (!bound) return;
    event.stopImmediatePropagation();
    host.hoverFootnote(view, bound.anchor, bound.ref.from, event);
  };
  const navigate = (event: MouseEvent) => {
    const backref = (event.target as Element)?.closest?.<HTMLElement>(
      '[data-markdown-plus-backreference]',
    );
    const values = /^(\d+):(\d+)$/.exec(backref?.dataset.markdownPlusBackreference ?? '');
    if (values) {
      if (backref!.closest('.internal-embed') !== events.closest('.internal-embed')) return;
      const current = host.editorDocument(view);
      const reference = current.footnotes
        .find((note) => note.ordinal === Number(values[1]))
        ?.references.find((ref) => ref.occurrence === Number(values[2]));
      if (reference) {
        event.preventDefault();
        event.stopImmediatePropagation();
        view.focus();
        view.dispatch({
          selection: { anchor: reference.from },
          effects: EditorView.scrollIntoView(reference.from, { y: 'center' }),
        });
      }
      return;
    }
    const bound = reference(event.target);
    if (!bound) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const target =
      event.ctrlKey || event.metaKey
        ? (bound.footnote.definition?.from ?? bound.ref.from + 2)
        : bound.ref.from + (bound.ref.inline ? 2 : 0);
    view.focus();
    view.dispatch({
      selection: { anchor: target },
      effects: EditorView.scrollIntoView(target, { y: 'center' }),
    });
  };
  events.addEventListener('mouseover', hover, true);
  events.addEventListener('click', navigate, true);
  component.register(() => {
    events.removeEventListener('mouseover', hover, true);
    events.removeEventListener('click', navigate, true);
  });
  if (cancelled || !host.active()) return;
  await host.reading.renderContent(
    element,
    body.innerHTML,
    new RenderBinding(document, compiled.document),
    file.path,
    component,
    events,
  );
}
