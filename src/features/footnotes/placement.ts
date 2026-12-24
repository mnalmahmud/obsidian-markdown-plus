import { relocateNativeFooter } from '../../core/native-footer';
import type { NativeNode } from '../../core/syntax';

const literal = new Set(['code', 'inlineCode', 'html', 'comment', 'math', 'inlineMath', 'yaml']);
/** `::: {#footnotes}` works like Pandoc's `::: {#refs}` for the bibliography. */
export function markPlacement(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (node.div?.id !== 'footnotes') {
      node.children?.forEach(visit);
      return;
    }
    if (node.children?.length || node.fences?.length !== 2) {
      (root.diagnostics ??= []).push(
        'The footnotes block must be empty and closed. Put its heading above it.',
      );
      return;
    }
    node.collection = { kind: 'footnotes' };
    delete node.div;
    delete node.fences;
  };
  visit(root);
}

/** Intercept concat only on this owned AST array, where native preparation appends its footer. */
export function placeFootnotes(root: NativeNode): void {
  let placement: NativeNode | undefined;
  const find = (node: NativeNode, withinNote = false) => {
    if (literal.has(node.type)) return;
    withinNote ||= ['footnoteDefinition', 'footnote'].includes(node.type);
    if (node.collection?.kind === 'footnotes') {
      if (withinNote || placement) {
        (root.diagnostics ??= []).push(
          withinNote
            ? 'Footnote placement cannot be inside a footnote.'
            : 'Only the first footnote placement is used.',
        );
        delete node.collection;
        return;
      }
      placement = node;
      node.footnotePlacement = true;
      node.type = 'paragraph';
      node.content = 'blocks';
      node.data = {
        hName: 'div',
        hProperties: {
          ...node.data?.hProperties,
          className: [node.data?.hProperties?.className, 'extended-markdown-footnotes-placement']
            .filter(Boolean)
            .join(' '),
        },
      };
      node.children = [];
      node.presentation = {
        ...node.presentation,
        feature: 'footnotes',
        attributes: node.presentation?.attributes ?? {},
        hidden: node.presentation?.hidden ?? [],
      };
      return;
    }
    node.children?.forEach((child) => find(child, withinNote));
  };
  find(root);
  if (placement && root.children) relocateNativeFooter(root, placement);
}
