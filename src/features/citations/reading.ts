import { sanitizeHTMLToDom } from 'obsidian';
import type { CitationResult } from '../../document/citations';
import type { RenderBinding } from '../../document/binding';
import { citationContents } from './content';
import { PresentationPatch } from '../../view/patch';
import { generatedLinks } from '../../view/navigation';

export function presentCitations(
  root: HTMLElement,
  binding: RenderBinding,
  result: CitationResult | undefined,
  documentId: string,
  navigate: (offset: number) => boolean,
) {
  const patch = new PresentationPatch();
  if (!result) return patch;
  const linkTarget = generatedLinks(root, patch, navigate);
  const bibliographyOffset =
    binding.document.markup.find(
      (markup) => markup.kind === 'container' && markup.attributes.id === 'refs',
    )?.from ?? binding.document.source.length;
  const scope = encodeURIComponent(documentId) + '-',
    embed = root.closest('.internal-embed'),
    content = (element: HTMLElement, html: string, id?: string) => {
      const before = [...element.childNodes];
      citationContents(element, html, id, scope);
      const applied = element.innerHTML;
      patch.cleanup(() => {
        if (element.innerHTML === applied) element.replaceChildren(...before);
      });
    };
  for (const element of root.querySelectorAll<HTMLElement>('[data-extended-markdown-citation]')) {
    if (
      element.closest('.internal-embed') !== embed ||
      element.dataset.extendedMarkdownDocument !== binding.native.key
    )
      continue;
    const citation = binding.citation(Number(element.dataset.extendedMarkdownCitation));
    if (!citation || citation.unsupported) continue;
    const html = result.clusters['c' + citation.index];
    if (html !== undefined) {
      content(element, html, citation.items[0]?.id);
      const link = element.querySelector<HTMLAnchorElement>('a.extended-markdown-citation-link');
      if (link) linkTarget(link, decodeURIComponent(link.hash.slice(1)), bibliographyOffset);
    } else
      patch.attribute(
        element,
        'title',
        'Unresolved citation: ' + citation.items.map((item) => item.id).join(', '),
      );
  }
  if (result.noteStyle)
    for (const link of root.querySelectorAll<HTMLAnchorElement>('.footnote-ref a')) {
      if (link.closest('.internal-embed') !== embed) continue;
      const ordinal = Number(/#fn-(\d+)(?:-|$)/.exec(link.getAttribute('href') ?? '')?.[1]),
        footnote = binding.footnote(ordinal, link.getAttribute('data-footref')),
        citation = binding.document.citations.find(
          (citation) => citation.ordinal === footnote?.ordinal,
        );
      const author = citation && result.authors['c' + citation.index];
      if (!author) continue;
      const prefix = link.ownerDocument.createElement('span');
      prefix.className = 'extended-markdown-citation-author';
      prefix.append(sanitizeHTMLToDom(author), link.ownerDocument.createTextNode(' '));
      link.closest('.footnote-ref')!.before(prefix);
      patch.inserted(prefix);
    }
  for (const element of [
    root,
    ...root.querySelectorAll<HTMLElement>('[data-extended-markdown-bibliography]'),
  ]) {
    if (
      !element.hasAttribute('data-extended-markdown-bibliography') ||
      element.closest('.internal-embed') !== embed ||
      element.dataset.extendedMarkdownDocument !== binding.native.key
    )
      continue;
    const body = element.ownerDocument.createElement('div');
    body.className = 'extended-markdown-bibliography';
    body.append(sanitizeHTMLToDom(result.bibliography));
    for (const anchor of body.querySelectorAll<HTMLElement>('[id^="ref-"]'))
      anchor.id = 'ref-' + scope + anchor.id.slice(4);
    element.append(body);
    patch.inserted(body);
  }
  return patch;
}
