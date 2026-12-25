export interface CitationItem {
  id: string;
  prefix?: string;
  prefixMarkup?: string;
  suffixMarkup?: string;
  suffix?: string;
  locator?: string;
  label?: string;
  'suppress-author'?: boolean;
  /** Written as `@Fig:id`, which capitalizes the word before the number. */
  capital?: boolean;
}
export interface CitationSyntax {
  unsupported?: boolean;
  items: CitationItem[];
  narrative: boolean;
  length: number;
}
export type TheoremKind = 'thm' | 'lem' | 'cor' | 'prp' | 'cnj' | 'def' | 'exm' | 'exr';
export type ReferenceKind = 'fig' | 'tbl' | 'eq' | 'lst' | 'sec' | TheoremKind;
export interface ReferenceOptions {
  prefixes?: Partial<Record<ReferenceKind, string[]>>;
  chapters?: boolean;
  chaptersDepth?: number;
}
/** Explanations of code lines: `# <1>` ends a line, and item 1 of the list below explains it. */
export interface CodeNotes extends Span {
  /** The code without its markers. */
  readonly text: string;
  readonly markers: readonly (Span & { readonly numbers: readonly number[] })[];
  /** The text of each list item, by its number. */
  readonly labels: Readonly<Record<number, string>>;
  /** The line of the list, counted from 0. */
  readonly list: number;
}
/** The numbers in use at one place in a note, so that another note can go on from them. */
export interface NumberingState {
  sections: number[];
  labels: (string | null | undefined)[];
  chapter: (number | string)[];
  targets: Partial<Record<ReferenceKind, number>>;
}
export interface Metadata {
  readonly lang?: string;
  readonly dir?: 'ltr' | 'rtl' | 'auto';
}
export interface Context extends Metadata {
  readonly system: string;
  readonly origin: 'metadata' | 'prose' | 'fallback';
  /** An explicit Unicode nu extension; plain language metadata does not force a style. */
  readonly forced?: boolean;
  readonly reason: string;
  readonly explicitDir?: Metadata['dir'];
}
export interface Span {
  readonly from: number;
  readonly to: number;
}
export interface ProtectedRange extends Span {
  readonly kind: string;
}
export interface Anchors {
  readonly headings: readonly (Span & { readonly heading: string; readonly level: number })[];
  readonly blocks: Readonly<Record<string, Span>>;
  /** Blocks inside a quote or callout, which Obsidian gives no ID, and the number of `>` marks. */
  readonly quoted: Readonly<Record<string, Span & { quote: number }>>;
}
export interface ListItem extends Span {
  readonly example?: string;
  readonly key: string;
  readonly ordinal: number;
  readonly line: number;
  readonly marker: Span;
}
export interface ListModel extends Span {
  readonly numbering?: ListConvention;
  readonly key: string;
  readonly index: number;
  readonly line: number;
  readonly endLine: number;
  readonly context: Context;
  readonly items: readonly ListItem[];
}
export interface ListConvention {
  readonly style: 'decimal' | 'lower-alpha' | 'upper-alpha' | 'lower-roman' | 'upper-roman';
  readonly prefix: string;
  readonly suffix: string;
}
export interface FootnoteReference extends Span {
  readonly occurrence: number;
  readonly inline: boolean;
  /** Its text shows in the margin. */
  readonly margin?: boolean;
}
export interface FootnoteModel {
  readonly id: string;
  readonly ordinal: number;
  readonly context: Context;
  readonly references: readonly FootnoteReference[];
  readonly definition?: Span;
}
export interface FootnoteDefinition extends Span {
  readonly dependencies: readonly string[];
  readonly id: string;
  readonly text: string;
  readonly marker?: Span;
  readonly ambiguous?: boolean;
}
interface PresentationData extends Span {
  readonly heading?: { numbers: readonly (number | string)[]; context: Context };
  readonly collection?: boolean;
  readonly prefix?: string;
  readonly codeLines?: {
    readonly start: number;
    readonly count: number;
    readonly anchors: boolean;
  };
  readonly documentReference?: readonly CitationItem[];
  readonly element?: 'embed' | 'table';
  readonly tableStart?: number;
  readonly editorEquation?: string;
  readonly nativeTableCells?: readonly (readonly boolean[])[];
  readonly previewAfter?: boolean;
  readonly exampleReference?: string;
  readonly target?: number;
  readonly feature: string;
  readonly tag?: string;
  readonly text?: string;
  readonly ruby?: readonly (readonly [string, string])[];
  readonly links?: readonly {
    text: string;
    target: number;
    separator?: string;
  }[];
  readonly attributes: Readonly<Record<string, string>>;
  readonly hidden: readonly Span[];
}
export type Markup = PresentationData &
  (
    | { readonly kind: 'inline'; readonly preview?: false }
    | { readonly kind: 'block'; readonly preview?: false }
    | { readonly kind: 'block' | 'container'; readonly preview: true }
  );
export type BlockPlan = Extract<Markup, { readonly preview: true }>;
export interface CitationModel extends Span, CitationSyntax {
  readonly index: number;
  readonly ordinal?: number;
  readonly note?: number;
  readonly withinNote?: boolean;
}
export interface DocumentTarget {
  readonly id: string;
  readonly marker?: Span;
  readonly kind: ReferenceKind;
  readonly ordinal: number;
  readonly chapter?: (number | string)[];
  readonly label?: string;
  readonly subfigure?: number;
  readonly caption?: string;
  readonly context: Context;
  readonly target: number;
}
export interface PreparedBlock {
  readonly markup: BlockPlan;
  readonly signature: string;
  readonly dependencies: string;
}
export interface DocumentModel {
  readonly properties: Readonly<Record<string, unknown>>;
  readonly protectedRanges: readonly ProtectedRange[];
  readonly blocks: readonly PreparedBlock[];
  readonly presentationThrough?: number;
  readonly environment: string;
  readonly outline?: readonly (Span & {
    readonly index: number;
    readonly title: string;
    readonly level: number;
    readonly numbers?: readonly (number | string)[];
    readonly context: Context;
  })[];
  readonly referenceOptions?: ReferenceOptions;
  readonly targets?: ReadonlyMap<string, DocumentTarget>;
  readonly crossReferenceKeys?: readonly (Span & { id: string })[];
  readonly codeNotes?: readonly CodeNotes[];
  readonly frontmatter?: Span;
  readonly citations: readonly CitationModel[];
  readonly examples: ReadonlyMap<string, { ordinal: number; context: Context; target: number }>;
  readonly markup: readonly Markup[];
  readonly key: string;
  readonly indexes: DocumentIndexes;
  readonly anchors: Anchors;
  readonly source: string;
  readonly metadata: Metadata;
  readonly lists: readonly ListModel[];
  readonly divs: readonly (Span & { readonly opening: Span; readonly closing?: Span })[];
  readonly footnotes: readonly FootnoteModel[];
  readonly namedFootnoteReferences?: readonly (Span & { readonly id: string })[];
  readonly definitions: readonly FootnoteDefinition[];
  readonly diagnostics: readonly string[];
  readonly lineOffsets: readonly number[];
}
export interface FormatResult {
  readonly text: string;
  readonly system: string;
  readonly requested: string;
  readonly tier: 'intl' | 'unicode' | 'rbnf' | 'fallback';
  readonly diagnostic?: string;
  readonly prefix: string;
  readonly suffix: string;
}

interface DocumentIndexes {
  readonly proseLines: ReadonlySet<number>;
  readonly items: ReadonlyMap<number, { list: ListModel; item: ListItem }>;
  readonly identifiers: ReadonlyMap<string, FootnoteModel>;
  readonly definitions: ReadonlyMap<string, FootnoteDefinition>;
}

/** A numbered heading, and its place in the contents list. */
export interface HeadingOutline {
  index: number;
  title: string;
  ordinal: number;
  parts: (number | string)[];
  numbers?: (number | string)[];
  unnumbered: boolean;
  excluded: boolean;
}
