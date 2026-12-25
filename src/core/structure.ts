import type {
  Span,
  Metadata,
  CitationItem,
  CitationSyntax,
  ReferenceKind,
  CodeNotes,
  NumberingState,
  ReferenceOptions,
  ListConvention,
  Markup,
  ProtectedRange,
} from './types';
import type { SourceRevision } from './source';

export interface DocumentNode {
  readonly type: string;
  readonly range?: Span;
  readonly line?: number;
  readonly endLine?: number;
  readonly children: readonly DocumentNode[];
  readonly value?: string;
  readonly title?: string;
  readonly content?: 'blocks' | 'inlines';
  readonly metadata?: Metadata;
  readonly identifier?: string;
  readonly margin?: boolean;
  readonly id?: string;
  readonly heading?: string;
  readonly depth?: number;
  readonly ordinal?: number;
  readonly occurrence?: number;
  readonly ordered?: boolean;
  readonly start?: number;
  readonly numbering?: ListConvention;
  readonly exampleList?: boolean;
  readonly example?: { label?: string; reset?: number };
  readonly key?: string;
  readonly index?: number;
  readonly generatedLabel?: boolean;
  readonly collection?: boolean;
  readonly div?: { opening: Span; closing?: Span; metadata: Metadata };
  readonly documentTarget?: {
    id: string;
    marker?: Span;
    kind: ReferenceKind;
    ordinal: number;
    chapter?: (number | string)[];
    label?: string;
    subfigure?: number;
    caption?: string;
  };
  readonly documentReference?: { items: CitationItem[] };
  readonly outline?: {
    index: number;
    title: string;
    ordinal: number;
    parts: (number | string)[];
    numbers?: (number | string)[];
    unnumbered: boolean;
    excluded: boolean;
  };
  readonly citation?: CitationSyntax & { raw: string; index: number; withinNote?: boolean };
}

/** A native parse translated into source facts; contains no DOM or native compiler nodes. */
export interface DocumentStructure {
  readonly source: SourceRevision;
  readonly root: DocumentNode;
  readonly key: string;
  readonly frontmatter?: unknown;
  readonly referenceOptions?: ReferenceOptions;
  readonly numberingEnd?: NumberingState;
  readonly diagnostics: readonly string[];
  readonly markup: readonly Markup[];
  readonly crossReferenceKeys?: readonly (Span & { id: string })[];
  readonly codeNotes?: readonly CodeNotes[];
  readonly protectedRanges: readonly ProtectedRange[];
}
