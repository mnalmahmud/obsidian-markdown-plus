import { advancePoint } from '../../core/positions';
import { literal, type NativeNode } from '../../core/syntax';
import type { SyntaxFeature } from '../../document/feature';

/** `- [!tip] Text` colors one list item like a callout. */
function markItems(node: NativeNode): void {
  if (literal.has(node.type)) return;
  node.children?.forEach(markItems);
  const paragraph = node.type === 'listItem' ? node.children?.[0] : undefined,
    [mark, text] = (paragraph?.type === 'paragraph' && paragraph.children) || [];
  // To Obsidian this is a link without a target.
  if (
    mark?.type !== 'linkReference' ||
    !/^!\S+$/.test(mark.label ?? '') ||
    !mark.position ||
    !/^[ \t]/.test(text?.value ?? '')
  )
    return;
  const type = mark.label!.slice(1).toLowerCase();
  node.data = {
    ...node.data,
    hProperties: { ...node.data?.hProperties, 'data-callout': type },
  };
  node.presentation = {
    feature: 'callouts',
    attributes: { callout: type },
    hidden: [{ start: mark.position.start, end: advancePoint(mark.position.end, ' ') }],
  };
  paragraph!.children![0] = {
    type: 'paragraph',
    data: { hName: 'span', hProperties: { className: 'callout-icon' } },
    children: [],
  };
}

export const callouts: SyntaxFeature = { name: 'callouts', arrange: markItems };
