import type { Editor } from 'obsidian';
import type { DocumentModel, Span } from '../core/types';

export interface TextEdit extends Span {
  readonly text: string;
}
interface Insertion {
  readonly edits: readonly TextEdit[];
  /** Where the cursor goes, in the changed text. */
  readonly cursor: number;
}

/** Put a block on its own lines, after the paragraph, code block or Properties at the cursor. */
export function insertBlock(model: DocumentModel, offset: number, block: string): Insertion {
  const { source } = model;
  const around = model.protectedRanges.find(
    ({ kind, from, to }) =>
      ['code', 'math', 'html', 'comment', 'yaml'].includes(kind) && from < offset && offset <= to,
  );
  let at = around?.to ?? offset;
  const lineEnd = (from: number) => {
    const end = source.indexOf('\n', from);
    return end < 0 ? source.length : end;
  };
  let start = source.lastIndexOf('\n', at - 1) + 1;
  at = lineEnd(at);
  while (!around && source.slice(start, at).trim() && at < source.length) {
    const next = lineEnd(at + 1);
    if (!source.slice(at + 1, next).trim()) break;
    start = at + 1;
    at = next;
  }
  const empty = !source.slice(start, at).trim();
  const from = empty ? start : at;
  const before = source.slice(0, from),
    after = source.slice(at);
  const lead = empty ? (!before.trim() || /\n[ \t]*\n$/.test(before) ? '' : '\n') : '\n\n';
  const tail = !after || /^\n[ \t]*(?:\n|$)/.test(after) ? '' : '\n';
  const text = lead + block + tail;
  return { edits: [{ from, to: at, text }], cursor: from + lead.length + block.length };
}

export function applyEdits(editor: Editor, edits: readonly TextEdit[]): void {
  editor.transaction({
    changes: edits.map(({ from, to, text }) => ({
      from: editor.offsetToPos(from),
      to: editor.offsetToPos(to),
      text,
    })),
  });
}

export function applyInsertion(editor: Editor, { edits, cursor }: Insertion): void {
  applyEdits(editor, edits);
  editor.setCursor(editor.offsetToPos(cursor));
}
