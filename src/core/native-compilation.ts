import { previewTree } from './native-blocks';
import type { DocumentStructure } from './structure';
import { offsetNode } from './positions';
import type { NativeDocument, NativeNode, NativeSections } from './syntax';
import { captureNativeFooter } from './native-footer';

/** Translates a compiled native tree into source facts. */
export type ReadStructure = (
  source: string,
  syntax: Pick<NativeDocument, 'tree' | 'frontmatter'>,
  sourceTree?: NativeNode,
) => DocumentStructure;
type Pair = [NativeNode, NativeNode];
/** Data only. The parser's own functions cannot leave the worker. */
function copy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copy) as T;
  if (!value || typeof value !== 'object') return value;
  const result = {} as T;
  for (const key in value) {
    const child = value[key];
    if (child !== undefined && typeof child !== 'function') result[key] = copy(child);
  }
  return result;
}

/** One compilation: preserve source topology, then record actual native assignments. */
export class NativeCompilation {
  private sourceTree?: NativeNode;
  private tree?: NativeNode;
  private readonly sourceNodes: Pair[] = [];
  private readonly renderNodes: Pair[] = [];
  readonly bom: boolean;
  constructor(
    readonly source: string,
    private readonly structure: ReadStructure,
  ) {
    this.bom = source.startsWith('\ufeff');
  }
  private shift(node: NativeNode) {
    if (this.bom) offsetNode(node, 1);
    return node;
  }
  private capture(root: NativeNode, pairs: Pair[]): NativeNode {
    const tree = copy(root);
    const visit = (original: NativeNode, snapshot: NativeNode) => {
      pairs.push([original, snapshot]);
      this.shift(snapshot);
      original.children?.forEach((child, i) => visit(child, snapshot.children![i]));
    };
    visit(root, tree);
    return tree;
  }
  sourceParsed(root: NativeNode) {
    this.sourceTree = this.capture(root, this.sourceNodes);
  }
  projected(root: NativeNode) {
    if (this.tree) return;
    // Semantic facts refer to source nodes. Generated rendering children cannot
    // replace the source children saved before projection.
    for (const [original, snapshot] of this.sourceNodes) {
      for (const key of [
        'identity',
        'outline',
        'documentTarget',
        'documentReference',
        'referenceOptions',
        'numberingEnd',
        'citation',
        'example',
        'exampleReference',
        'start',
        'numbering',
        'generatedLabel',
        'margin',
        'diagnostics',
      ] as const) {
        const value = original[key];
        if (value !== undefined) Object.assign(snapshot, { [key]: copy(value) });
        else delete snapshot[key];
      }
      if (original.citation && original.type === 'footnote') snapshot.type = 'footnote';
    }
    this.tree = this.capture(root, this.renderNodes);
  }
  private callouts(pairs: readonly Pair[], rendering: boolean) {
    const copies = new Map(pairs);
    const saved = (node: NativeNode) => copies.get(node) ?? node;
    const position = (node: NativeNode) =>
      node.position && {
        ...node.position,
        start: { ...node.position.start },
        end: { ...node.position.end },
      };
    for (const [original, snapshot] of pairs) {
      if (original.type !== 'callout') continue;
      if (rendering) snapshot.renderChildren = copy(snapshot.children ?? []);
      const paragraphTitle = snapshot.children?.[0]?.type === 'paragraph';
      snapshot.children = original.children?.flatMap((part) => {
        if (part.type === 'callout-title') {
          if (part.position?.start.offset === part.position?.end.offset) return [];
          const children = part.children?.map(saved);
          return paragraphTitle
            ? [this.shift({ type: 'paragraph', position: position(part), children })]
            : (children ?? []);
        }
        return (part.children ?? []).map((child) => {
          const node = saved(child);
          if (child.type === 'paragraph') {
            node.children = child.children?.map(saved);
            node.position = position(child);
            this.shift(node);
          }
          return node;
        });
      });
    }
  }
  finish(result: NativeSections): NativeDocument {
    if (!this.tree) throw Error('Native source tree was not captured');
    for (const [original, snapshot] of [...this.renderNodes, ...this.sourceNodes]) {
      if (original.id) snapshot.id = original.id;
      const heading = original.data?.hProperties?.dataHeading;
      if (typeof heading === 'string') snapshot.heading = heading;
      const match = /^fnref-(\d+)(?:-(\d+))?$/.exec(
        String(original.data?.hProperties?.['data-footnote-id'] ?? ''),
      );
      if (match) {
        snapshot.ordinal = Number(match[1]);
        snapshot.occurrence = Number(match[2] ?? 0);
      }
    }
    // Callout title/body boundaries, like footnote ordinals, are native decisions.
    this.callouts(this.renderNodes, true);
    this.callouts(this.sourceNodes, false);
    captureNativeFooter(this.renderNodes, this.bom ? 1 : 0);
    const document = this.structure(
      this.source,
      { tree: this.tree, frontmatter: result.frontmatter },
      this.sourceTree ?? this.tree,
    );
    const tree = document.markup.some((mark) => mark.preview)
      ? previewTree(this.tree)
      : { ...this.tree, children: [] };
    return {
      tree,
      document,
      frontmatter: result.frontmatter,
      bytes: (JSON.stringify(tree).length + JSON.stringify(document).length) * 2,
    };
  }
}
