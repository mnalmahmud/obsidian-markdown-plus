import { sanitizeHTMLToDom } from 'obsidian';

/** Preserve CSL punctuation and markup while making a citation's first entry reachable. */
export function citationContents(
  element: HTMLElement,
  html: string,
  id?: string,
  scope = '',
): void {
  const content = sanitizeHTMLToDom(html);
  if (id && !element.closest('a') && !content.querySelector('a')) {
    const link = element.ownerDocument.createElement('a');
    link.className = 'extended-markdown-citation-link';
    link.href = '#' + encodeURIComponent('ref-' + scope + encodeURIComponent(id));
    link.append(content);
    element.replaceChildren(link);
  } else element.replaceChildren(content);
}
