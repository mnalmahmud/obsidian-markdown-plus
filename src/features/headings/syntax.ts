import { plainLabel } from '../../core/labels';
import type { NativeNode } from '../../core/syntax';
import type { NumberingState } from '../../core/types';
import type { SyntaxFeature } from '../../document/feature';
import { advanceSection } from '../../document/references';

const literal = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment', 'yaml']);

/** Number headings once; references, chapter prefixes and contents reuse this index. */
function prepareHeadings(
  root: NativeNode,
  properties: Record<string, unknown>,
  previous?: NumberingState,
) {
  const counters = [...(previous?.sections ?? [0, 0, 0, 0, 0, 0])],
    labels = [...(previous?.labels ?? [])];
  root.numberingEnd = { sections: counters, labels, chapter: [], targets: {} };
  let index = 0;
  const numbered = properties.numberSections === true;
  const requested = Number(properties.sectionsDepth ?? 0),
    chapter = Number(properties.chaptersDepth ?? 1);
  const depth =
    requested < 0
      ? 6
      : requested === 0
        ? Math.max(1, Math.min(6, chapter || 1))
        : Math.max(1, Math.min(6, requested || 1));
  const visit = (node: NativeNode, sections = true) => {
    if (literal.has(node.type) || node.collection) return;
    if (sections && node.type === 'heading' && node.depth) {
      const attributes = node.presentation?.attributes ?? {},
        classes = attributes.className?.split(/\s+/) ?? [];
      const unnumbered = classes.includes('unnumbered') || !!node.theoremTitle;
      if (!unnumbered) advanceSection(counters, node.depth, numbered, attributes.number);
      if (!node.theoremTitle) {
        labels[node.depth - 1] = attributes.label;
        labels.fill(undefined, node.depth);
      }
      const overflow = !counters.slice(0, node.depth).every(Number.isSafeInteger);
      if (overflow)
        (root.diagnostics ??= []).push(
          'Section number exceeds the exact integer range; the heading title is used for references.',
        );
      const parts = overflow
        ? [attributes.label ?? plainLabel(node)]
        : counters.slice(0, node.depth).map((value, at) => labels[at] ?? value);
      node.outline = {
        index: index++,
        title: plainLabel(node).trim(),
        ordinal: overflow ? 0 : counters[node.depth - 1],
        parts,
        unnumbered: unnumbered || overflow,
        ...(numbered && !unnumbered && !overflow && node.depth <= depth ? { numbers: parts } : {}),
        excluded:
          node.theoremTitle ||
          classes.includes('no_toc') ||
          (unnumbered && classes.includes('unlisted')),
      };
      const marker: NativeNode = {
        type: 'paragraph',
        content: 'blocks',
        data: {
          hName: 'span',
          hProperties: { 'data-extended-markdown-heading-target': String(node.outline.index) },
        },
        children: [],
      };
      const start =
        node.children?.find((child) => child.position)?.position?.start ?? node.position!.start;
      marker.position = { start: { ...start }, end: { ...start } };
      node.children!.unshift(marker);
    }
    const nested =
      sections &&
      !node.table &&
      !node.review &&
      !['blockquote', 'list', 'listItem', 'footnoteDefinition', 'table'].includes(node.type);
    node.children?.forEach((child) => visit(child, nested));
  };
  visit(root);
}

export const headings: SyntaxFeature = {
  name: 'headings',
  resolve: (root, { properties, previous }) => prepareHeadings(root, properties, previous),
};
