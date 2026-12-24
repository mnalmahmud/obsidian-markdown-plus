import type { DocumentModel } from '../core/types';
import { sameNumeralUsage } from '../core/context';

/** Two plain words, with sentence punctuation only at the end, cannot form a Markdown marker. */
export const plainProseLine = (text: string) =>
  /^[\p{L}\p{M}\p{N}]+(?:[ \t]+[\p{L}\p{M}\p{N}]+)+[.!?]?$/u.test(text);

export interface ProseChange {
  from: number;
  line: number;
  before: string;
  after: string;
}

/** Retain prepared output only for proven prose edits after every indexed dependency. */
export function preservesPresentation(
  document: DocumentModel | undefined,
  changes: readonly ProseChange[],
): boolean {
  return (
    !!document &&
    document.presentationThrough !== undefined &&
    changes.length > 0 &&
    changes.every(
      (change) =>
        change.from >= document.presentationThrough! &&
        document.indexes.proseLines.has(change.line) &&
        plainProseLine(change.before) &&
        plainProseLine(change.after) &&
        sameNumeralUsage(change.before, change.after),
    )
  );
}
