import type { Span, Metadata, ListConvention, Markup, ProtectedRange } from '../core/types';
import type { CitationItem, CitationSyntax } from '../features/citations/syntax';
import type { ReferenceKind, ReferenceOptions } from '../features/references/format';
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
  readonly substitution?: { key: string; text?: string };
  readonly collection?: boolean;
  readonly attributeDefinition?: string;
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
  readonly diagnostics: readonly string[];
  readonly markup: readonly Markup[];
  readonly crossReferenceKeys?: readonly (Span & { id: string })[];
  readonly attributeDefinitions: readonly Span[];
  readonly glossaryDefinitions: readonly (Span & { key: string; term: string })[];
  readonly protectedRanges: readonly ProtectedRange[];
}
