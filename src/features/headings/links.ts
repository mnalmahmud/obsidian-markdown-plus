import { plainLabel } from '../../core/labels';
import type { NativeNode } from '../../core/syntax';

const literal = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment', 'yaml']);
const key = (title: string) => title.trim().replace(/\s+/g, ' ').toLowerCase();

/** `[My Heading]` links to that heading when no link definition has the same name. */
export function linkHeadings(root: NativeNode): void {
  const definitions = new Set<string>(),
    headings = new Map<string, number>(),
    references: NativeNode[] = [];
  const collect = (node: NativeNode) => {
    if (literal.has(node.type)) return;
    if (node.type === 'definition' && node.identifier) definitions.add(key(node.identifier));
    if (node.outline && !headings.has(key(node.outline.title)))
      headings.set(key(node.outline.title), node.outline.index);
    if (node.type === 'linkReference' && node.identifier) references.push(node);
    node.children?.forEach(collect);
  };
  collect(root);
  for (const node of references) {
    const name = key(node.identifier!),
      index = headings.get(name);
    if (index === undefined || definitions.has(name)) continue;
    node.type = 'paragraph';
    node.headingReference = index;
    node.data = {
      hName: 'a',
      hProperties: {
        href: '#extended-markdown-heading-' + index,
        'data-extended-markdown-heading-reference': String(index),
      },
    };
    node.presentation = {
      feature: 'headings',
      text: plainLabel(node),
      attributes: {},
      hidden: [],
    };
    delete node.identifier;
    delete node.label;
  }
}
