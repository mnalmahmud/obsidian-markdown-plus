import type { NativeNode } from '../../core/syntax';
import type { SyntaxFeature } from '../../document/feature';
import { propertyLink } from './property';

const literal = new Set(['code', 'inlineCode', 'html', 'comment', 'math', 'inlineMath', 'yaml']);
const invisible = new Set(['blockid', 'extendedAttributes', 'comment', 'iembed']);

const isProperty = (node: NativeNode) => node.type === 'iembed' && !!propertyLink(node.href ?? '');

/** Walk away from an embed until its source line ends. */
function hasText(siblings: NativeNode[], before: boolean): boolean {
  for (const node of siblings) {
    if (node.type === 'break') return false;
    if (node.type !== 'text') {
      if (invisible.has(node.type) && !isProperty(node)) continue;
      return true;
    }
    const lines = (node.value ?? '').split('\n');
    if ((before ? lines.at(-1)! : lines[0]).trim()) return true;
    if (lines.length > 1) return false;
  }
  return false;
}

/** `The limit is ![[Rules#^max]] per day.` reads as one sentence. */
function markInline(node: NativeNode, withinText = false): void {
  if (literal.has(node.type) || !node.children) return;
  const children = node.children;
  node.children = children.flatMap((child, index) => {
    const inline =
      withinText ||
      hasText(children.slice(0, index).reverse(), true) ||
      hasText(children.slice(index + 1), false);
    markInline(child, inline && ['strong', 'emphasis', 'delete', 'highlight'].includes(child.type));
    return inline && child.type === 'iembed' && child.href?.includes('#^')
      ? // The attributes feature gives the embed this class in every view.
        [child, { type: 'extendedAttributes', value: '{.extended-markdown-inline-embed}' }]
      : [child];
  });
}

/** `![[Prices#:price]]` becomes a place for the value, so that Obsidian doesn't load the note. */
function placeProperties(node: NativeNode): void {
  if (literal.has(node.type)) return;
  node.children = node.children?.map((child) => {
    placeProperties(child);
    return isProperty(child)
      ? {
          type: 'paragraph',
          position: child.position,
          data: {
            hName: 'span',
            hProperties: {
              className: 'extended-markdown-property',
              'data-extended-markdown-property': child.href!,
            },
          },
          children: [],
        }
      : child;
  });
}

/** `40 ^max` would leave a space before the text that follows the embed. */
function trimBeforeIds(node: NativeNode): void {
  if (literal.has(node.type)) return;
  node.children?.forEach((child, index, children) => {
    const previous = children[index - 1];
    if (child.type === 'blockid' && index === children.length - 1 && previous?.type === 'text')
      previous.value = previous.value?.trimEnd();
    trimBeforeIds(child);
  });
}

export const embeds: SyntaxFeature = {
  name: 'embeds',
  group: (root) => markInline(root),
  arrange: placeProperties,
  resolve: trimBeforeIds,
};
