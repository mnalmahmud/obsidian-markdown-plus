import type { ReferenceKind } from '../features/references/format';
import type { CitationItem, CitationSyntax } from '../features/citations/syntax';
import type { FeatureFlags } from './features';
import type { ListConvention } from './types';

interface Position {
  line: number;
  column: number;
  offset: number;
}
export interface NativeNode {
  type: string;
  footnotePlacement?: boolean;
  renderNode?: NativeNode;
  sourceType?: string;
  alt?: string;
  figure?: boolean;
  listing?: boolean;
  subfigures?: boolean;
  review?: boolean;
  glossary?: {
    term: string;
    key?: string;
    definition?: boolean;
    inline?: boolean;
    target?: string;
  };
  previewNode?: NativeNode;
  editorCaption?: 'replace' | 'after';
  generatedLabel?: boolean;
  substitution?: { key: string; text?: string };
  collection?: {
    kind: 'toc' | 'fig' | 'tbl' | 'lst' | 'footnotes';
    levels?: number[];
    ordered?: boolean;
  };
  outline?: {
    index: number;
    title: string;
    ordinal: number;
    parts: (number | string)[];
    numbers?: (number | string)[];
    unnumbered: boolean;
    excluded: boolean;
  };
  referenceOptions?: import('../features/references/format').ReferenceOptions;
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
  attributeDefinition?: string;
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
    feature?: keyof FeatureFlags;
    tag?: string;
    text?: string;
    attributes: Record<string, string>;
    hidden: NonNullable<NativeNode['position']>[];
  };
  fences?: NonNullable<NativeNode['position']>[];
  data?: { hName?: string; hProperties?: Record<string, unknown> };
  children?: NativeNode[];
  renderChildren?: NativeNode[];
  content?: 'blocks' | 'inlines';
  table?: {
    kind: 'grid' | 'simple' | 'pipe';
    columns: number;
    sectioned?: boolean;
    nativeCells?: boolean[][];
  };
  caption?: { prefix: string; suffix: string; attributes?: Record<string, string> };
  position?: { start: Position; end: Position; indent?: number[] };
}
export interface NativeDocument {
  document: import('../document/structure').DocumentStructure;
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
