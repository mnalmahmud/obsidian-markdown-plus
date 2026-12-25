import type { Span } from '../../core/types';
import { mergedCells } from '../../document/merged-cells';
import type { TextEdit } from '../../view/insert';

export interface PipeTable extends Span {
  /** The cells of the header and of each row, without the spaces around their text. */
  readonly rows: readonly (readonly Span[])[];
}
const delimiterRow = /^[\s>]*(?=.*\|)\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

function rowCells(line: string, start: number): Span[] {
  const first = /^[\s>]*\|?/.exec(line)![0].length,
    cells: Span[] = [];
  for (let at = first, from = first; at <= line.length; at++) {
    if (line[at] === '\\') at++;
    else if (line[at] === '|' || (at === line.length && line.slice(from).trim())) {
      const text = line.slice(from, at),
        lead = text.trim() ? text.search(/\S/) : Math.min(1, text.length);
      cells.push({ from: start + from + lead, to: start + from + lead + text.trim().length });
      from = at + 1;
    }
  }
  return cells;
}

/** The pipe table on the line at this place. */
export function pipeTable(source: string, offset: number): PipeTable | undefined {
  const lines: Span[] = [];
  const lineAt = (at: number): Span => {
    const end = source.indexOf('\n', at);
    return { from: source.lastIndexOf('\n', at - 1) + 1, to: end < 0 ? source.length : end };
  };
  const text = (line: Span) => source.slice(line.from, line.to);
  for (let line = lineAt(offset); text(line).includes('|'); line = lineAt(line.from - 1)) {
    lines.unshift(line);
    if (!line.from) break;
  }
  if (!lines.length) return;
  while (lines.at(-1)!.to < source.length) {
    const next = lineAt(lines.at(-1)!.to + 1);
    if (!text(next).includes('|')) break;
    lines.push(next);
  }
  const header = lines.findIndex((line) => delimiterRow.test(text(line))) - 1;
  if (header < 0 || lines[header].from > offset) return;
  const rows = [lines[header], ...lines.slice(header + 2)].map((line) =>
    rowCells(text(line), line.from),
  );
  return { from: lines[header].from, to: lines.at(-1)!.to, rows };
}

/** Which cell of the table is at this place. */
export function cellAt(table: PipeTable, offset: number) {
  for (const [row, cells] of table.rows.entries()) {
    const column = cells.findIndex(({ from, to }) => from - 1 <= offset && offset <= to + 1);
    if (column >= 0) return { row, column };
  }
}

/** `{.red}` or `{width=30%}`, which must stay at the end of its cell. */
const cellOptions = /(?:^|\s+)\{(?:\.|[\w-]+=)[^{}|]*\}$/;

/** The edits that join the cell at this place with its neighbors, or that split it. */
export function mergeEdits(source: string, table: PipeTable, row: number, column: number) {
  const { rows } = table,
    texts = rows.map((cells) => cells.map(({ from, to }) => source.slice(from, to)));
  // For example, a `|` in code. The parser can see other cells here than this does.
  if (rows.some((cells) => cells.length !== rows[0].length)) return {};
  const cells = mergedCells(texts),
    find = (y: number, x: number) =>
      cells.find(
        (cell) =>
          cell.row <= y &&
          y < cell.row + cell.height &&
          cell.column <= x &&
          x < cell.column + cell.width,
      );
  const cell = find(row, column);
  if (!cell) return {};
  const fill = (mark: (y: number) => string): TextEdit[] =>
    rows
      .slice(cell.row, cell.row + cell.height)
      .flatMap((line, index) =>
        line
          .slice(cell.column, cell.column + cell.width)
          .map((span) => ({ ...span, text: mark(index) })),
      );
  const text = texts[cell.row][cell.column];
  const join = (target: typeof cell | undefined, mark: (y: number) => string) => {
    if (!target) return;
    const into = texts[target.row][target.column],
      options = cellOptions.exec(into)?.[0] ?? '',
      joined = [into.slice(0, into.length - options.length), text.replace(cellOptions, '')];
    return [
      {
        ...rows[target.row][target.column],
        text: (joined.filter(Boolean).join(' ') + options).trim(),
      },
      ...fill(mark),
    ];
  };
  const above = cell.row > 1 ? find(cell.row - 1, cell.column) : undefined,
    left = cell.column ? find(cell.row, cell.column - 1) : undefined;
  return {
    above: join(
      above?.column === cell.column && above.width === cell.width ? above : undefined,
      () => '^',
    ),
    left: join(left?.row === cell.row && left.height === cell.height ? left : undefined, (y) =>
      y ? '^' : '<',
    ),
    split: cell.width * cell.height > 1 ? fill(() => '').slice(1) : undefined,
  };
}
