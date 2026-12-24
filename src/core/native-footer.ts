import { offsetNode } from './positions';
import type { NativeNode } from './syntax';

const isFooter = (node: NativeNode) =>
  node.type === 'element' &&
  ['section', 'div'].includes(node.data?.hName ?? '') &&
  String(node.data?.hProperties?.className ?? '')
    .split(/\s+/)
    .includes('footnotes');

/** Own only the observed native footer append on this AST array. */
export function relocateNativeFooter(root: NativeNode, owner: NativeNode): void {
  const wrap = (children: NativeNode[]) => {
    const concat = children.concat;
    Object.defineProperty(children, 'concat', {
      configurable: true,
      value: (...parts: (NativeNode | ConcatArray<NativeNode>)[]) => {
        const result = Reflect.apply(concat, children, parts) as NativeNode[];
        const at = result.findIndex(isFooter);
        if (at < 0) {
          wrap(result);
          return result;
        }
        const footer = result.splice(at, 1)[0];
        const backrefs = (node: NativeNode) => {
          const properties = node.data?.hProperties;
          const match = /#fnref-(\d+)(?:-(\d+))?$/.exec(String(properties?.href ?? ''));
          if (
            properties &&
            match &&
            String(properties.className ?? '').includes('footnote-backref')
          )
            properties['data-extended-markdown-backreference'] = match[1] + ':' + (match[2] ?? '0');
          node.children?.forEach(backrefs);
        };
        backrefs(footer);
        owner.children = [footer];
        return result;
      },
    });
  };
  wrap(root.children!);
}

/** The footer and references remain the exact native rendering, with its assigned identities. */
export function captureNativeFooter(
  nodes: readonly [NativeNode, NativeNode][],
  offset = 0,
): boolean {
  const prepared = (node: NativeNode): NativeNode => {
    const copy = JSON.parse(JSON.stringify(node)) as NativeNode;
    const normalize = (part: NativeNode) => {
      if (offset) offsetNode(part, offset);
      part.children?.forEach(normalize);
    };
    normalize(copy);
    return copy;
  };
  if (!nodes.some(([node]) => node.footnotePlacement)) return false;
  if (
    nodes.some(([node]) =>
      /^fnref-\d+/.test(String(node.data?.hProperties?.['data-footnote-id'] ?? '')),
    ) &&
    !nodes.some(([node]) => node.footnotePlacement && node.children?.some(isFooter))
  )
    (nodes[0][1].diagnostics ??= []).push(
      'Native footnote placement is unavailable; the native footer remains at the end.',
    );
  for (const [original, copy] of nodes) {
    if (original.footnotePlacement) copy.renderChildren = original.children?.map(prepared) ?? [];
    if (/^fnref-\d+/.test(String(original.data?.hProperties?.['data-footnote-id'] ?? '')))
      copy.renderNode = { ...prepared(original), sourceType: copy.sourceType ?? copy.type };
  }
  return true;
}
