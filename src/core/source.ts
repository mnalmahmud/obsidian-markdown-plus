export interface SourceRevision {
  readonly text: string;
  readonly lines: readonly number[];
}

/** Exact editor text and its UTF-16 coordinates, independent of a renderer's AST. */
export class SourceText implements SourceRevision {
  readonly lines: readonly number[];
  constructor(readonly text: string) {
    const lines = [0];
    for (const match of text.matchAll(/\r\n?|\n/g)) lines.push(match.index + match[0].length);
    this.lines = lines;
  }
  line(index: number): number {
    return this.lines[index] ?? this.text.length;
  }
  offset(point: { line: number; column: number }): number {
    return this.line(point.line - 1) + point.column - 1;
  }
}
