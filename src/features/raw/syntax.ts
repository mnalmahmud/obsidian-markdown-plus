import type { NativeNode } from '../../core/syntax';
import type { SyntaxFeature } from '../../document/feature';

const literal = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment', 'yaml']);
const html = new Set(['html', 'html4', 'html5']);

/** Raw HTML is shown. Text for another format, such as LaTeX, is left out, as Pandoc does. */
function raw(node: NativeNode, format: string, wrapper: 'span' | 'div'): NativeNode {
  return html.has(format)
    ? { type: 'html', value: node.value, position: node.position }
    : { type: 'paragraph', data: { hName: wrapper }, children: [], position: node.position };
}

/** `` `<b>x</b>`{=html} `` and fenced blocks that start with ```` ```{=html} ````. */
function rawText(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (literal.has(node.type) || !node.children) return;
    node.children = node.children.map((child, index, siblings) => {
      const block = child.type === 'code' && /^\{=([\w-]+)\}$/.exec(child.lang ?? '');
      if (block) return raw(child, block[1], 'div');
      const next = siblings[index + 1];
      const marker =
        child.type === 'inlineCode' &&
        next?.type === 'text' &&
        /^\{=([\w-]+)\}/.exec(next.value ?? '');
      if (!marker) {
        visit(child);
        return child;
      }
      next.value = next.value!.slice(marker[0].length);
      if (next.position) {
        const start = { ...next.position.start };
        start.column += marker[0].length;
        start.offset += marker[0].length;
        next.position = { ...next.position, start };
      }
      return raw(child, marker[1], 'span');
    });
  };
  visit(root);
}

export const rawFormats: SyntaxFeature = { name: 'raw', group: rawText };
