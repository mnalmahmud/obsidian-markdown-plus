import type { NativeNode } from '../../core/syntax';
import type { SyntaxFeature } from '../../document/feature';
import { markMarginNotes, placeMarginNotes } from './margin';
import { markPlacement, placeFootnotes } from './placement';

/** Apply content semantics before Obsidian assigns ordinals, footers and targets. */
function prepareFootnotes(root: NativeNode): void {
  const definitions = new Set<string>();
  function collect(node: NativeNode) {
    if (node.type === 'comment') return;
    if (node.type === 'footnoteDefinition' && node.identifier)
      definitions.add(node.identifier.toLowerCase());
    for (const child of node.children ?? []) collect(child);
  }
  function visit(node: NativeNode) {
    if (node.type === 'comment') {
      node.children = [];
      return;
    }
    if (!node.children) return;
    const children: NativeNode[] = [];
    for (const child of node.children) {
      visit(child);
      const id = child.identifier?.slice(1),
        label = child.label?.slice(1),
        position = child.position;
      if (
        child.type !== 'linkReference' ||
        !child.identifier?.startsWith('^') ||
        !id ||
        !label ||
        /[\s[\]]/.test(label) ||
        !definitions.has(id.toLowerCase()) ||
        !position
      ) {
        children.push(child);
        continue;
      }
      const end = position.end,
        length = label.length + 3,
        start = { line: end.line, column: end.column - length, offset: end.offset - length };
      children.push(
        { type: 'text', value: '[' },
        ...(child.children ?? []),
        { type: 'text', value: ']' },
        {
          type: 'footnoteReference',
          identifier: id,
          label,
          position: { start, end, indent: [] },
        },
      );
    }
    node.children = children;
  }
  collect(root);
  visit(root);
}

export const footnotes: SyntaxFeature = {
  name: 'footnotes',
  group: markMarginNotes,
  attach: (root) => {
    prepareFootnotes(root);
    markPlacement(root);
  },
  resolve: (root, { properties }) => {
    placeMarginNotes(root, properties.footnotes === 'margin');
    placeFootnotes(root);
  },
};
