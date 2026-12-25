import type { NativeFunction } from '../core/hooks';
import type { SourcePoint } from '../core/positions';
import type { NativeNode } from '../core/syntax';
import type { NumberingState } from '../core/types';
import type { CitationEnvironment } from './citations';

export interface SyntaxOptions {
  smartPunctuation: boolean;
}
/** What parsing a note takes from other files. */
export interface SyntaxResources {
  readonly citations?: CitationEnvironment;
  /** Where the note that this one continues stopped counting. */
  readonly previous?: NumberingState;
}
/** The resources are only known in the resolve step. */
export interface SyntaxContext extends SyntaxResources {
  /** The note's Properties. */
  readonly properties: Record<string, unknown>;
  readonly options: SyntaxOptions;
  /** Parse text that a feature found inside something else, such as a caption. */
  inline: (source: string, point: SourcePoint) => NativeNode[];
}
type Step = (root: NativeNode, context: SyntaxContext) => void;

/**
 * What a feature adds to parsing. This also runs in the worker, so it cannot use Obsidian's API
 * or the page. The four steps run in this order; within a step, features run in list order.
 */
export interface SyntaxFeature {
  readonly name: string;
  /** New blocks. They are tried before `before`, or before a paragraph. */
  readonly blocks?: Record<
    string,
    { tokenize: NativeFunction; before?: string; interruptsParagraph?: boolean }
  >;
  /** Changes to Obsidian's own blocks, by name. */
  readonly wraps?: readonly (readonly [
    block: string,
    wrap: (original: NativeFunction) => NativeFunction,
  ])[];
  readonly inlines?: Record<string, NativeFunction>;
  /** Text in brackets that is also the name of a link definition stays a link. */
  readonly yieldsToLinks?: boolean;
  /** Build nested structure from the parsed blocks. */
  readonly group?: Step;
  /** Attach facts written in the source. The source tree is saved after this step. */
  readonly attach?: Step;
  /** Rearrange blocks for display. */
  readonly arrange?: Step;
  /** Number things and resolve what refers to them. */
  readonly resolve?: Step;
}
