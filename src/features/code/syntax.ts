import type { NativeNode } from '../../core/syntax';
import type { SyntaxFeature } from '../../document/feature';

const literal = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment', 'yaml']);

function numberLines(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (node.children?.[0]?.type === 'code') {
      const classes = node.presentation?.attributes.className?.split(/\s+/) ?? [];
      if (classes.includes('numberLines') || classes.includes('number-lines')) {
        const lines = {
          start: Number(node.presentation?.attributes.startFrom ?? 1),
          count: (node.children[0].value ?? '').split('\n').length,
          anchors: classes.includes('lineAnchors') || classes.includes('line-anchors'),
        };
        node.codeLines = lines;
        node.data ??= {};
        node.data.hProperties = {
          ...node.data.hProperties,
          'data-extended-markdown-code-lines': JSON.stringify(lines),
        };
      }
    }
    if (!literal.has(node.type)) node.children?.forEach(visit);
  };
  visit(root);
}

export const code: SyntaxFeature = { name: 'code', resolve: numberLines };
