import type { NativeNode } from './syntax';

/** Plain labels avoid duplicating footnotes, citations or nested interactive links in indexes. */
export function plainLabel(node: NativeNode): string {
  if (
    node.generatedLabel ||
    node.type === 'comment' ||
    node.type === 'footnoteReference' ||
    node.type === 'footnote' ||
    node.citation
  )
    return '';
  if (node.type === 'text' || node.type === 'inlineCode' || node.type === 'inlineMath')
    return node.value ?? '';
  if (node.type === 'image' || node.type === 'imageReference') return node.alt ?? '';
  if (node.type === 'ilink') return node.title ?? '';
  if (node.type === 'break') return ' ';
  return (node.children ?? []).map(plainLabel).join('');
}

export const hasClass = (classes: string | undefined, name: string): boolean =>
  !!classes?.split(/\s+/).includes(name);
