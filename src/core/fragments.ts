import type { NativeNode } from './syntax';
import type { SourcePoint } from './positions';

/** The lines of a text, read as far as they are used. Most of a note is not in the block at hand. */
export class LineReader {
  private readonly lines: string[] = [];
  /** Where each line that was read begins, and the one after it. */
  readonly offsets = [0];
  constructor(private readonly source: string) {}
  at(index: number): string | undefined {
    while (this.lines.length <= index) {
      const start = this.offsets[this.lines.length];
      if (start > this.source.length) return;
      const newline = this.source.indexOf('\n', start),
        end = newline < 0 ? this.source.length : newline;
      this.lines.push(this.source.slice(start, end));
      this.offsets.push(end + 1);
    }
    return this.lines[index];
  }
}

export interface NativeBlockParser {
  offset: Record<number, number>;
  toOffset(point: { line: number; column: number }): number;
  tokenizeBlock(source: string, point: SourcePoint): NativeNode[];
}
export function nativeLinePoint(
  parser: Pick<NativeBlockParser, 'offset' | 'toOffset'>,
  start: SourcePoint,
  row: number,
  column = 0,
): SourcePoint {
  const point = {
    line: start.line + row,
    column: (row ? 1 + (parser.offset[start.line + row] ?? 0) : start.column) + column,
  };
  return { ...point, offset: parser.toOffset(point) };
}
/** Native block parsing for discontiguous cell/definition lines, with exact original positions. */
export function nativeBlockLines(
  parser: NativeBlockParser,
  lines: { text: string; point: SourcePoint }[],
): NativeNode[] {
  const owner = parser as NativeBlockParser & { offset?: Record<number, number> },
    descriptor = Object.getOwnPropertyDescriptor(owner, 'offset');
  let nodes: NativeNode[];
  try {
    owner.offset = {};
    nodes = owner.tokenizeBlock(lines.map((line) => line.text).join('\n'), {
      line: 1,
      column: 1,
      offset: 0,
    });
  } finally {
    if (descriptor) Object.defineProperty(owner, 'offset', descriptor);
    else Reflect.deleteProperty(owner, 'offset');
  }
  const point = (value: SourcePoint): SourcePoint => {
    const origin = lines[value.line - 1]?.point ??
      lines.at(-1)?.point ?? { line: 1, column: 1, offset: 0 };
    return {
      line: origin.line,
      column: origin.column + value.column - 1,
      offset: origin.offset + value.column - 1,
    };
  };
  const visit = (node: NativeNode) => {
    if (node.position)
      node.position = { start: point(node.position.start), end: point(node.position.end) };
    for (const range of [...(node.fences ?? []), ...(node.presentation?.hidden ?? [])]) {
      range.start = point(range.start);
      range.end = point(range.end);
    }
    node.children?.forEach(visit);
  };
  nodes.forEach(visit);
  return nodes;
}
