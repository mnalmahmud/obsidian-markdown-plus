import type { NativeDocument, NativeNode } from './syntax';
import type { DocumentModel, BlockPlan, Span } from './types';

interface BlockSource {
  node: NativeNode;
  containers: readonly NativeNode[];
}

export const isNativeBlock = (node: NativeNode): boolean =>
  !!(
    (node.table &&
      (node.table.nativeCells || !node.children?.some((child) => child.editorCaption))) ||
    node.editorCaption ||
    node.div ||
    ((node.figure || node.listing) && !node.children?.some((child) => child.editorCaption)) ||
    node.review ||
    node.collection
  );

const isDefinition = (node: NativeNode): boolean =>
  node.type === 'definition' || node.type === 'footnoteDefinition';

/** Keep full preview roots and external definitions, plus the paths leading to them. */
export function previewTree(root: NativeNode): NativeNode {
  const select = (node: NativeNode): NativeNode | undefined => {
    if (isNativeBlock(node) || isDefinition(node) || node.type === 'yaml') return node;
    if (!node.children?.length) return;
    const children = descendants(node);
    return children.length ? { ...node, children } : undefined;
  };
  const descendants = (node: NativeNode) => {
    const children: NativeNode[] = [];
    for (const child of node.children ?? []) {
      const kept = select(child);
      if (kept) children.push(kept);
    }
    return children;
  };
  return { ...root, children: descendants(root) };
}

/** Private native projection index; source and view consumers never receive its nodes. */
export class NativeBlocks {
  private blocks = new Map<string, BlockSource>();
  private definitions: (Span & { node: NativeNode })[] = [];
  private yaml: NativeNode[];
  constructor(
    readonly syntax: NativeDocument,
    readonly document: DocumentModel,
  ) {
    this.yaml = syntax.tree.children?.filter((node) => node.type === 'yaml') ?? [];
    const point = (p: { line: number; column: number }) =>
      (document.lineOffsets[p.line - 1] ?? 0) + p.column - 1;
    const visit = (node: NativeNode, containers: readonly NativeNode[]) => {
      if (node.position) {
        const from = point(node.position.start),
          to = point(node.position.end);
        // A number under a block has the same range as the block itself.
        if (isNativeBlock(node))
          this.blocks.set(`${from}:${to}:${node.editorCaption === 'after'}`, { node, containers });
        if (isDefinition(node)) this.definitions.push({ from, to, node });
      }
      const nested = node.div ? [...containers, node] : containers;
      node.children?.forEach((child) => visit(child, nested));
    };
    visit(syntax.tree, []);
  }
  block(markup: BlockPlan): NativeNode {
    const block = this.blocks.get(`${markup.from}:${markup.to}:${!!markup.previewAfter}`);
    if (!block) throw Error('The block no longer has a native source node');
    let selected = block.node;
    if (selected.editorCaption)
      selected = {
        ...selected,
        data: {
          hName: 'div',
          hProperties: {
            ...selected.data?.hProperties,
            className: 'markdown-plus-editor-caption',
          },
        },
      };
    for (const context of [...block.containers].reverse())
      selected = {
        ...context,
        children: [selected],
        data: { ...context.data, hProperties: { ...context.data?.hProperties, id: undefined } },
      };
    return {
      ...this.syntax.tree,
      children: [
        ...this.yaml,
        selected,
        ...this.definitions
          .filter((part) => !(part.from >= markup.from && part.to <= markup.to))
          .map((part) => part.node),
      ],
    };
  }
}
