import type {
  CitationItem,
  CitationSyntax,
  HeadingOutline,
  ListConvention,
  ReferenceKind,
  NumberingState,
  ReferenceOptions,
} from './types';

/** Nodes whose text is not Markdown. */
export const literal: ReadonlySet<string> = new Set([
  'code',
  'inlineCode',
  'math',
  'inlineMath',
  'html',
  'comment',
  'yaml',
]);

/** Nodes that stand inside a paragraph. */
export const inline: ReadonlySet<string> = new Set([
  'link',
  'ilink',
  'linkReference',
  'image',
  'imageReference',
  'inlineCode',
  'iembed',
  'emphasis',
  'strong',
  'delete',
]);

interface Position {
  line: number;
  column: number;
  offset: number;
}
export interface NativeNode {
  type: string;
  footnotePlacement?: boolean;
  /** A footnote that also shows beside its text. */
  margin?: boolean;
  renderNode?: NativeNode;
  sourceType?: string;
  alt?: string;
  href?: string;
  figure?: boolean;
  /** An Obsidian block ID, such as `fig-flow`, that numbers this block. */
  blockLabel?: string;
  listing?: boolean;
  subfigures?: boolean;
  /** The heading that names a theorem. It is not a section of the note. */
  theoremTitle?: boolean;
  review?: boolean;
  editorCaption?: 'replace' | 'after';
  generatedLabel?: boolean;
  collection?: {
    kind: 'toc' | 'fig' | 'tbl' | 'lst' | 'footnotes';
    levels?: number[];
  };
  outline?: HeadingOutline;
  referenceOptions?: ReferenceOptions;
  numberingEnd?: NumberingState;
  codeNotes?: {
    text: string;
    lines: { line: number; marker: string; numbers: number[] }[];
    labels: Record<number, string>;
    list: number;
  };
  codeLines?: { start: number; count: number; anchors: boolean };
  documentTarget?: {
    id: string;
    kind: ReferenceKind;
    ordinal: number;
    chapter?: (number | string)[];
    label?: string;
    subfigure?: number;
    caption?: string;
  };
  documentReference?: { items: CitationItem[] };
  formatCitation?: (syntax: CitationSyntax) => NativeNode[] | undefined;
  citation?: CitationSyntax & { raw: string; index: number; withinNote?: boolean };
  identity?: { document: string; node: string; index: number };
  identifier?: string;
  label?: string;
  value?: string;
  depth?: number;
  ordered?: boolean;
  start?: number;
  numbering?: ListConvention;
  exampleList?: boolean;
  example?: { label?: string; reset?: number };
  exampleReference?: string;
  diagnostics?: string[];
  attributeId?: string;
  attributeSources?: string[];
  referenceSource?: string;
  title?: string;
  lang?: string;
  meta?: string;
  id?: string;
  heading?: string;
  ordinal?: number;
  occurrence?: number;
  div?: Record<string, string>;
  presentation?: {
    element?: 'embed';
    /** The feature that produced this presentation. */
    feature?: string;
    tag?: string;
    text?: string;
    /** Parts of the text, each with the reading above it. */
    ruby?: [string, string][];
    attributes: Record<string, string>;
    hidden: NonNullable<NativeNode['position']>[];
  };
  fences?: NonNullable<NativeNode['position']>[];
  data?: { hName?: string; hProperties?: Record<string, unknown> };
  children?: NativeNode[];
  renderChildren?: NativeNode[];
  content?: 'blocks' | 'inlines';
  table?: {
    kind: 'grid' | 'multiline' | 'pipe';
    columns: number;
    nativeCells?: boolean[][];
  };
  /** A table cell whose text the plugin wrote. */
  computed?: boolean;
  caption?: { prefix: string; suffix: string; attributes?: Record<string, string> };
  position?: { start: Position; end: Position; indent?: number[] };
}
export interface NativeDocument {
  document: import('./structure').DocumentStructure;
  bytes?: number;
  tree: NativeNode;
  frontmatter?: unknown;
}
export type NativeSource = (source: string) => NativeDocument;
export interface NativeSections {
  sections: { html: string }[];
  frontmatter?: unknown;
}

export const nativeSectionHtml = (result: NativeSections): string[] =>
  result.sections.map((section) => section.html);

/** An HTML element that holds blocks. */
export const blockElement = (
  tag: string,
  children: NativeNode[],
  properties: Record<string, unknown> = {},
): NativeNode => ({
  type: 'paragraph',
  data: { hName: tag, hProperties: properties },
  content: 'blocks',
  children,
});

/** Whether the headings in this node are sections of the note. */
export const holdsSections = (node: NativeNode) =>
  !node.table &&
  !node.review &&
  !['blockquote', 'list', 'listItem', 'footnoteDefinition', 'table'].includes(node.type);

/** `$$x$$` alone in its paragraph, apart from its label. Obsidian reads it as inline math. */
export function loneEquation(node: NativeNode) {
  if (node.type !== 'paragraph' || node.data?.hName) return;
  const [math, ...rest] = (node.children ?? []).filter(
    (child) => child.type !== 'break' && (child.type !== 'text' || child.value?.trim()),
  );
  if (
    math?.type === 'inlineMath' &&
    String(math.data?.hProperties?.className).split(/\s+/).includes('math-block')
  )
    return { math, rest };
}
/** Turn its paragraph into the same block as an equation on several lines. */
export function makeEquation(node: NativeNode, math: NativeNode): void {
  node.type = 'math';
  node.value = math.value;
  node.data = { ...math.data, hName: 'div' };
  delete node.children;
}
