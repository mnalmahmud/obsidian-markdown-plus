import { eastAsianWidth } from 'get-east-asian-width';

export interface Cell {
  row: number;
  column: number;
  rowspan: number;
  colspan: number;
  lines: { row: number; from: number; to: number }[];
}
interface TableGeometry {
  cells: Cell[];
  rows: number;
  rowLines: number[];
  columns: number;
  widths: number[];
  head: number;
  foot: number;
  align: ('left' | 'right' | 'center' | undefined)[];
  end: number;
}

const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const visible =
    /[^\p{Default_Ignorable_Code_Point}\p{Control}\p{Format}\p{Nonspacing_Mark}\p{Enclosing_Mark}\p{Surrogate}]/u,
  emoji =
    /^\p{Regional_Indicator}{2}$|^(?![\d#*])\p{Emoji}\uFE0F|^\p{Emoji_Modifier_Base}\p{Emoji_Modifier}|^[\d#*]\uFE0F?\u20E3$|\p{Extended_Pictographic}.*\u200D.*\p{Extended_Pictographic}/u,
  separate = /[\p{Spacing_Mark}\uFF00-\uFFEF]/u;
/** How many columns a character fills in a monospaced font, as in a terminal. */
export function columns(character: string): number {
  if (/^[ -~]$/.test(character)) return 1;
  const start = character.search(visible);
  if (start < 0) return 0;
  if (emoji.test(character)) return 2;
  const [base, ...marks] = character.slice(start).normalize('NFC');
  return [base, ...marks.filter((mark) => separate.test(mark))].reduce(
    (width, part) => width + eastAsianWidth(part.codePointAt(0)!),
    0,
  );
}
/** A line as terminal columns. They are measured on first use, because most lines are not in a table. */
export class VisualLine {
  private columns?: { characters: string[]; offsets: number[] };
  constructor(readonly text: string) {}
  get characters() {
    return this.measure().characters;
  }
  get offsets() {
    return this.measure().offsets;
  }
  private measure() {
    if (this.columns) return this.columns;
    const characters: string[] = [],
      offsets: number[] = [];
    for (const { segment, index } of segments.segment(this.text)) {
      const width = segment === '\t' ? 4 - (characters.length % 4) : columns(segment);
      for (let i = 0; i < width; i++) {
        characters.push(i === 0 ? segment : '');
        offsets.push(index);
      }
    }
    offsets.push(this.text.length);
    return (this.columns = { characters, offsets });
  }
}
const horizontal = (line: VisualLine, a: number, b: number) =>
  /^[+=:-]+$/.test(line.characters.slice(a, b + 1).join(''));
export function gridGeometry(lines: VisualLine[]): TableGeometry | undefined {
  const top = lines[0]?.characters.join('');
  if (!top || !/^\+(?:[-=:]+\+)+$/.test(top)) return;
  const width = lines[0].characters.length - 1,
    xs = new Set<number>([...top.matchAll(/\+/g)].map((match) => match.index)),
    ys: number[] = [],
    edges: { row: number; from: number; to: number }[] = [];
  let end = -1;
  for (let row = 0; row < lines.length; row++) {
    const line = lines[row],
      chars = line.characters;
    if (
      chars.length !== width + 1 ||
      !['+', '|'].includes(chars[0]) ||
      !['+', '|'].includes(chars[width])
    )
      break;
    const borders = chars.map((c) => (c.length === 1 && '+-=:|'.includes(c) ? c : ' ')).join('');
    for (const match of borders.matchAll(/\+[-=:]+(?=\+)/g))
      edges.push({ row, from: match.index, to: match.index + match[0].length });
    if (row > 0 && /^\+(?:[-=:]+\+)+$/.test(borders)) {
      end = row;
      if (!lines[row + 1] || lines[row + 1].characters[0] !== '|') break;
    }
  }
  if (end < 2) return;
  const adjacency = new Map<number, number[]>();
  for (const edge of edges)
    if (edge.row <= end) {
      adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), edge.to]);
      adjacency.set(edge.to, [...(adjacency.get(edge.to) ?? []), edge.from]);
    }
  const queue = [...xs];
  for (let i = 0; i < queue.length; i++)
    for (const neighbor of adjacency.get(queue[i]) ?? [])
      if (!xs.has(neighbor)) {
        xs.add(neighbor);
        queue.push(neighbor);
      }
  for (const edge of edges)
    if (edge.row <= end && xs.has(edge.from) && xs.has(edge.to) && !ys.includes(edge.row))
      ys.push(edge.row);
  ys.sort((a, b) => a - b);
  const x = [...xs].sort((a, b) => a - b),
    rows = ys.length - 1,
    columns = x.length - 1;
  if (rows < 1 || columns < 1 || ys.some((y, i) => i > 0 && y - ys[i - 1] < 2)) return;
  const parent = Array.from({ length: rows * columns }, (_, i) => i);
  const find = (n: number): number => {
    while (parent[n] !== n) {
      parent[n] = parent[parent[n]];
      n = parent[n];
    }
    return n;
  };
  const join = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  const vertical = (r: number, c: number) => {
    const at = x[c];
    if (
      !['+', '|'].includes(lines[ys[r]].characters[at]) ||
      !['+', '|'].includes(lines[ys[r + 1]].characters[at])
    )
      return false;
    for (let y = ys[r] + 1; y < ys[r + 1]; y++)
      if (!['|', '+'].includes(lines[y].characters[at])) return false;
    return true;
  };
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      if (
        (r === 0 && !horizontal(lines[0], x[c], x[c + 1])) ||
        (r === rows - 1 && !horizontal(lines[end], x[c], x[c + 1])) ||
        (c === 0 && !vertical(r, 0)) ||
        (c === columns - 1 && !vertical(r, columns))
      )
        return;
      if (c + 1 < columns && !vertical(r, c + 1)) join(r * columns + c, r * columns + c + 1);
      if (r + 1 < rows && !horizontal(lines[ys[r + 1]], x[c], x[c + 1]))
        join(r * columns + c, (r + 1) * columns + c);
    }
  const groups = new Map<number, { r: number; c: number }[]>();
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      const id = find(r * columns + c);
      const group = groups.get(id) ?? [];
      group.push({ r, c });
      groups.set(id, group);
    }
  const cells: Cell[] = [];
  for (const group of groups.values()) {
    const r0 = Math.min(...group.map((p) => p.r)),
      r1 = Math.max(...group.map((p) => p.r)) + 1,
      c0 = Math.min(...group.map((p) => p.c)),
      c1 = Math.max(...group.map((p) => p.c)) + 1;
    if (group.length !== (r1 - r0) * (c1 - c0)) return;
    cells.push({
      row: r0,
      column: c0,
      rowspan: r1 - r0,
      colspan: c1 - c0,
      lines: Array.from({ length: ys[r1] - ys[r0] - 1 }, (_, n) => ({
        row: ys[r0] + 1 + n,
        from: x[c0] + 1,
        to: x[c1],
      })),
    });
  }
  const separators = ys
    .map((y, index) => ({ index, line: lines[y] }))
    .filter(
      ({ line }) =>
        line.characters.includes('=') &&
        x.slice(0, -1).every((a, i) => horizontal(line, a, x[i + 1])),
    );
  const head = separators.find((s) => s.index > 0 && s.index < rows)?.index ?? 0;
  const foot =
    separators.length > 1 && separators.at(-1)!.index === rows ? separators.at(-2)!.index : rows;
  if (
    cells.some(
      (cell) =>
        (cell.row < head && cell.row + cell.rowspan > head) ||
        (cell.row < foot && cell.row + cell.rowspan > foot),
    )
  )
    return;
  const alignment = lines[ys[head] ?? 0];
  return {
    cells: cells.sort((a, b) => a.row - b.row || a.column - b.column),
    rows,
    rowLines: ys.slice(0, -1).map((line) => line + 1),
    columns,
    widths: x.slice(0, -1).map((n, i) => x[i + 1] - n),
    head,
    foot,
    align: x.slice(0, -1).map((a, i) => {
      const slice = alignment.characters.slice(a + 1, x[i + 1]).join('');
      return slice.startsWith(':')
        ? slice.endsWith(':')
          ? 'center'
          : 'left'
        : slice.endsWith(':')
          ? 'right'
          : undefined;
    }),
    end,
  };
}

const dashes = (line: string) => /^ {0,3}-{3,}(?:[ \t]+-{3,})+[ \t]*$/.test(line);
/** Rows are separated by blank lines, and dashed lines stand above and below the table. */
export function multilineGeometry(lines: VisualLine[]): TableGeometry | undefined {
  const plain = lines.map((line) => line.text),
    first = dashes(plain[0] ?? ''),
    hasOuter = /^ {0,3}-{3,}[ \t]*$/.test(plain[0] ?? '');
  let separator = first ? 0 : plain.findIndex((line, i) => i > 0 && i < 12 && dashes(line));
  if (separator < 0 || (!first && !hasOuter)) return;
  const ranges = [...plain[separator].matchAll(/-{3,}/g)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }));
  if (ranges.length < 2) return;
  const bounds = ranges.map((r, i) => (i === 0 ? 0 : r.start)),
    columns = ranges.length;
  let end = separator + 1;
  while (end < plain.length && !/^ {0,3}-{3,}(?:[ \t]+-{3,})*[ \t]*$/.test(plain[end])) end++;
  if (end >= plain.length || end === separator + 1) return;
  // Without the outer lines, only a blank line between rows tells this from ordinary text.
  if (!hasOuter && plain.slice(separator + 1, end).every((line) => line.trim())) return;
  const groups: number[][] = [];
  if (separator > (hasOuter ? 1 : 0))
    groups.push(
      Array.from({ length: separator - (hasOuter ? 1 : 0) }, (_, n) => (hasOuter ? 1 : 0) + n),
    );
  let group: number[] = [];
  for (let row = separator + 1; row < end; row++)
    if (plain[row].trim()) group.push(row);
    else if (group.length) {
      groups.push(group);
      group = [];
    }
  if (group.length) groups.push(group);
  if (!groups.length) return;
  const cells = groups.flatMap((group, row) =>
    bounds.map((from, column) => ({
      row,
      column,
      rowspan: 1,
      colspan: 1,
      lines: group.map((r) => ({
        row: r,
        from,
        to: bounds[column + 1] ?? lines[r].characters.length,
      })),
    })),
  );
  return {
    cells,
    rows: groups.length,
    rowLines: groups.map((group) => group[0]),
    columns,
    widths: ranges.map((r) => r.end - r.start),
    head: separator > (hasOuter ? 1 : 0) ? 1 : 0,
    foot: groups.length,
    align: ranges.map((range) => {
      const header = lines[groups[0][0]].characters.slice(range.start, range.end).join(''),
        left = /^\s/.test(header),
        right = /\s$/.test(header);
      return left ? (right ? 'center' : 'right') : right ? 'left' : undefined;
    }),
    end,
  };
}
