import { calculateCells } from './formulas';
import type { NativeFunction } from '../../core/hooks';
import { blockElement, literal, type NativeNode } from '../../core/syntax';
import { nativeLinePoint, nativeBlockLines, type NativeBlockParser } from '../../core/fragments';
import { advancePoint, type SourcePoint } from '../../core/positions';
import { gridGeometry, multilineGeometry, VisualLine } from './geometry';
import { parseAttributes, safeAttributes } from '../../document/attributes';
import type { SyntaxFeature } from '../../document/feature';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): SourcePoint };

type TableGroup = 'thead' | 'tbody' | 'tfoot';
/** Put consecutive rows of one kind under a single table section. */
function tableGroups(rows: NativeNode[], kinds: TableGroup[]): NativeNode[] {
  const groups: NativeNode[] = [];
  rows.forEach((row, index) => {
    if (groups.at(-1)?.data?.hName !== kinds[index]) groups.push(blockElement(kinds[index], []));
    groups.at(-1)!.children!.push(row);
  });
  return groups;
}

/** A grid border, or a dashed line with the next one near. Either of the two has several columns. */
const tableStart =
  /^ {0,3}(?:\+(?:[-=:]+\+)+|-{3,}(?:[ \t]*\n(?:[^\n]*\n){0,10} *-{3,}[ \t]+-{3,}|[ \t]+-{3,}[^\n]*\n(?:[^\n]*\n){0,10} *---))/;
/** The table and at most a few lines after it, because the rest of the note can be long. */
function tableText(source: string, indent: number): string {
  if (source[indent] === '+') {
    const end = source.search(/\n(?! *[+|])/);
    return end < 0 ? source : source.slice(0, end);
  }
  // The header is at most 12 lines, and the first dashes after it close the table.
  const closing = new RegExp(`\\n {0,${indent + 3}}-{3,}(?:[ \\t]+-{3,})*[^\\S\\n]*(?=\\n|$)`, 'g');
  for (let line = 0; line < 12; line++) {
    closing.lastIndex = source.indexOf('\n', closing.lastIndex) + 1;
    if (!closing.lastIndex) return source;
  }
  return closing.exec(source) ? source.slice(0, closing.lastIndex) : source;
}
function extendedTable(this: NativeBlockParser, eat: Eat, source: string, silent?: boolean) {
  if (!tableStart.test(source)) return;
  const indent = /^ */.exec(source)![0].length;
  if (indent > 3) return;
  const raw = tableText(source, indent).split('\n');
  const start = eat.now(),
    lines = raw.map(
      (line) => new VisualLine(line.slice(Math.min(indent, /^ */.exec(line)![0].length)).trimEnd()),
    );
  const grid = raw[0].trimStart().startsWith('+');
  const geometry = grid ? gridGeometry(lines) : multilineGeometry(lines);
  if (!geometry) return;
  const last = geometry.end;
  const offsets = [0];
  raw.forEach((line) => offsets.push(offsets.at(-1)! + line.length + 1));
  const rows: NativeNode[] = [],
    kinds: TableGroup[] = [];
  for (let row = 0; row < geometry.rows; row++) {
    const cells = geometry.cells
      .filter((cell) => cell.row === row)
      .map((cell) => {
        const fragments = cell.lines.map((part) => {
          const line = lines[part.row],
            from = line.offsets[part.from] ?? line.text.length,
            to = line.offsets[part.to] ?? line.text.length;
          const text = line.text.slice(from, to),
            cut = /^ */.exec(text)![0].length;
          return {
            text: text.trimEnd(),
            cut,
            point: nativeLinePoint(
              this,
              start,
              part.row,
              Math.min(indent, /^ */.exec(raw[part.row])![0].length) + from,
            ),
          };
        });
        const nonempty = fragments.filter((f) => f.text.trim()),
          common = nonempty.length ? Math.min(...nonempty.map((f) => f.cut)) : 0;
        const children = nativeBlockLines(
          this,
          fragments.map((f) => ({
            text: f.text.slice(common),
            point: advancePoint(f.point, f.text.slice(0, common)),
          })),
        );
        const header = row < geometry.head;
        const result = blockElement(header ? 'th' : 'td', children, {
          'data-markdown-plus-column': String(cell.column),
          ...(cell.rowspan > 1 ? { rowSpan: cell.rowspan } : {}),
          ...(cell.colspan > 1 ? { colSpan: cell.colspan } : {}),
          ...(header ? { scope: cell.colspan > 1 ? 'colgroup' : 'col' } : {}),
          ...(geometry.align[cell.column]
            ? { style: `text-align:${geometry.align[cell.column]}` }
            : {}),
        });
        if (fragments.length)
          result.position = {
            start: fragments[0].point,
            end: advancePoint(fragments.at(-1)!.point, fragments.at(-1)!.text),
          };
        return result;
      });
    kinds.push(row < geometry.head ? 'thead' : row >= geometry.foot ? 'tfoot' : 'tbody');
    const origin = geometry.rowLines[row],
      from = nativeLinePoint(this, start, origin);
    const positions = cells.flatMap((cell) => (cell.position ? [cell.position] : []));
    const node = blockElement('tr', cells);
    node.position = {
      start: from,
      end: positions.reduce(
        (end, position) => (position.end.offset > end.offset ? position.end : end),
        advancePoint(from, raw[origin]),
      ),
    };
    rows.push(node);
  }
  const columns = geometry.widths.reduce((a, b) => a + b, 0),
    children = [
      blockElement(
        'colgroup',
        geometry.widths.map((w) =>
          blockElement('col', [], { style: `width:${(w / columns) * 100}%` }),
        ),
      ),
    ];
  if (silent) return true;
  children.push(...tableGroups(rows, kinds));
  const consumed = offsets[last] + raw[last].length;
  const table = blockElement('table', children, {
    className: 'markdown-plus-table',
    style: 'width:100%',
  });
  table.table = { kind: grid ? 'grid' : 'multiline', columns: geometry.columns };
  table.presentation = { feature: 'tables', attributes: {}, hidden: [] };
  return eat(source.slice(0, consumed))(table);
}

interface InlineParser {
  tokenizeInline: (source: string, point: SourcePoint) => NativeNode[];
}
/** Let the native paragraph tokenizer choose its boundary and parse inline content once. */
function withTableCaptions(original: NativeFunction) {
  const tokenizer = function (this: InlineParser, eat: Eat, source: string, silent?: boolean) {
    const prefix = /^(?: {0,3})(?:[Tt]able:|:)[ \t]+/.exec(source)?.[0];
    if (!prefix) return Reflect.apply(original, this, [eat, source, silent]) as unknown;
    const descriptor = Object.getOwnPropertyDescriptor(this, 'tokenizeInline'),
      inline = this.tokenizeInline;
    let first = true,
      suffix = '',
      attributes: Record<string, string> | undefined;
    this.tokenizeInline = function (text, point) {
      if (first) {
        first = false;
        const match = /[ \t]+(\{[^\n]*\})[ \t]*$/.exec(text),
          parsed = match && parseAttributes(match[1]);
        attributes = parsed ? safeAttributes(parsed, true) : undefined;
        if (attributes && match) {
          suffix = match[0];
          text = text.slice(0, match.index);
        }
        return inline.call(this, text.slice(prefix.length), advancePoint(point, prefix));
      }
      return inline.call(this, text, point);
    };
    try {
      const node = Reflect.apply(original, this, [eat, source, silent]) as
        NativeNode | boolean | undefined;
      if (node && typeof node !== 'boolean') node.caption = { prefix, suffix, attributes };
      return node;
    } finally {
      if (descriptor) Object.defineProperty(this, 'tokenizeInline', descriptor);
      else Reflect.deleteProperty(this, 'tokenizeInline');
    }
  };
  Object.assign(tokenizer, original);
  return tokenizer;
}

export const mergedCell = 'markdown-plus-merged-cell';
/**
 * In a pipe table, a cell that holds only `<` joins the cell on its left, and `^` the cell above.
 * Joined cells stay in the row, hidden, because Obsidian's table editor counts them.
 */
function mergeCells(table: NativeNode): void {
  const rows = (table.children ?? []).map((row) => row.children ?? []);
  const marks = rows.map((row) =>
    row.map((cell) => {
      const [text, ...rest] = cell.children ?? [];
      const { start, end } = text?.position ?? {};
      // An escaped `\^` is two characters long in the source.
      return text?.type === 'text' && !rest.length && end!.offset - start!.offset === 1
        ? text.value
        : undefined;
    }),
  );
  const isMark = (row: number, column: number) => ['<', '^'].includes(marks[row]?.[column] ?? '');
  rows.forEach((cells, row) =>
    cells.forEach((cell, column) => {
      if (isMark(row, column)) return;
      let width = 1,
        height = 1;
      while (marks[row][column + width] === '<') width++;
      const joins = (below: number) =>
        marks[below]?.[column] === '^' &&
        cells.slice(column, column + width).every((_, index) => isMark(below, column + index));
      // A header cell cannot reach into the body.
      while (row > 0 && joins(row + height)) height++;
      if (width * height === 1) return;
      const properties = { rowSpan: height, colSpan: width };
      cell.data = { ...cell.data, hProperties: { ...cell.data?.hProperties, ...properties } };
      for (let y = row; y < row + height; y++)
        for (let x = column; x < column + width; x++)
          if (y !== row || x !== column)
            rows[y][x].data = {
              ...rows[y][x].data,
              hProperties: { className: mergedCell },
            };
    }),
  );
}
/** `{.red}` at the end of a cell belongs to the cell, and `{width=30%}` in the header to the column. */
function cellAttributes(cell: NativeNode, header: boolean): void {
  const attributes = cell.children?.at(-1),
    before = cell.children?.at(-2),
    parsed = attributes?.type === 'extendedAttributes' && parseAttributes(attributes.value!),
    { className, width: given } = (parsed && safeAttributes(parsed)) || {},
    // HTML has only these units for a column.
    width = header && /(?:%|px)$/.test(given ?? '') ? given : undefined;
  if (!(className || width) || (before && before.type !== 'text')) return;
  cell.children!.pop();
  if (before) before.value = before.value!.trimEnd();
  cell.computed = true;
  cell.data = {
    ...cell.data,
    hProperties: {
      ...cell.data?.hProperties,
      ...(className && { className, 'data-markdown-plus-class': className }),
      ...(width && { width }),
    },
  };
}

function nativePipe(node: NativeNode): void {
  const align = (node as NativeNode & { align?: string[] }).align;
  const rows = (node.children ?? []).map((row, index) => ({
    ...blockElement(
      'tr',
      (row.children ?? []).map((cell, column) => ({
        ...blockElement(index === 0 ? 'th' : 'td', cell.children ?? [], {
          ...(index === 0 ? { scope: 'col' } : {}),
          'data-markdown-plus-column': String(column),
          ...(align?.[column] ? { style: `text-align:${align[column]}` } : {}),
          ...cell.data?.hProperties,
        }),
        position: cell.position,
        content: 'inlines' as const,
      })),
    ),
    position: row.position,
  }));
  node.children = tableGroups(
    rows,
    rows.map((_row, index) => (index === 0 ? 'thead' : 'tbody')),
  );
  const cells = rows.map((row) => row.children!.map(needsDocument)),
    enhanced = isEnhanced(rows, cells);
  node.table = {
    kind: 'pipe',
    columns: align?.length ?? 0,
    ...(enhanced ? { nativeCells: cells } : {}),
  };
  node.type = 'paragraph';
  node.content = 'blocks';
  node.data = {
    ...node.data,
    hName: 'table',
    hProperties: { ...node.data?.hProperties, className: 'markdown-plus-table' },
  };
}

const isEnhanced = (rows: NativeNode[], cells: boolean[][]) =>
  cells.some((row) => row.some(Boolean)) ||
  rows.some((row) =>
    row.children?.some((cell) => cell.data?.hProperties?.className === mergedCell),
  );

function markNativeCells(table: NativeNode) {
  const columns = (table as NativeNode & { align?: string[] }).align?.length;
  if (!columns) return;
  const cells = table.children?.map((row) => (row.children ?? []).map(needsDocument));
  if (!cells || !isEnhanced(table.children!, cells)) return;
  // The native editor locates its table by AST type in its own isolated parse.
  table.table = { kind: 'pipe', columns, nativeCells: cells };
  table.presentation = { feature: 'tables', attributes: {}, hidden: [] };
}

/** Live Preview's native table compiler receives the table source by itself. */
function needsDocument(node: NativeNode): boolean {
  return !!(
    node.computed ||
    node.type === 'footnoteReference' ||
    node.type === 'footnote' ||
    node.type === 'extendedAttributes' ||
    node.citation ||
    node.exampleReference ||
    node.children?.some(needsDocument)
  );
}

function enhanceTables(root: NativeNode): void {
  if (!root.children || literal.has(root.type)) return;
  root.children.forEach(enhanceTables);
  for (const node of root.children) {
    if (node.type !== 'table') continue;
    const rows = (node.children ?? []).map((row) => row.children ?? []);
    rows.forEach((row, y) => row.forEach((cell) => cellAttributes(cell, !y)));
    calculateCells(rows);
    mergeCells(node);
  }
  for (let i = 0; i < root.children.length; i++) {
    const caption = root.children[i];
    if (!caption.caption) continue;
    const previous = root.children[i - 1],
      next = root.children[i + 1],
      isTable = (node: NativeNode | undefined) => node && (node.type === 'table' || node.table);
    const table =
      isTable(previous) && caption.position!.start.line - previous.position!.end.line <= 2
        ? previous
        : isTable(next) && next.position!.start.line - caption.position!.end.line <= 2
          ? next
          : undefined;
    const { prefix, suffix, attributes } = caption.caption;
    if (!table) {
      caption.children = [
        { type: 'text', value: prefix },
        ...(caption.children ?? []),
        ...(suffix ? [{ type: 'text', value: suffix }] : []),
      ];
      continue;
    }
    if (table.type === 'table') nativePipe(table);
    caption.data = { hName: 'caption', hProperties: { className: 'markdown-plus-caption' } };
    caption.content = undefined;
    if (table.table?.kind === 'pipe') {
      caption.editorCaption = 'replace';
      caption.presentation = { feature: 'tables', attributes: {}, hidden: [] };
    }
    table.children!.unshift(caption);
    if (suffix) (table.attributeSources ??= []).push(suffix.trim());
    table.data!.hProperties = {
      ...table.data?.hProperties,
      ...attributes,
      className: [table.data?.hProperties?.className, attributes?.className]
        .filter(Boolean)
        .join(' '),
    };
    table.position = {
      start: previous === table ? table.position!.start : caption.position!.start,
      end: previous === table ? caption.position!.end : table.position!.end,
    };
    table.presentation = { feature: 'tables', attributes: {}, hidden: [] };
    root.children.splice(i, 1);
    i--;
  }
  for (const node of root.children) if (node.type === 'table') markNativeCells(node);
}

export const tables: SyntaxFeature = {
  name: 'tables',
  blocks: { extendedTable: { tokenize: extendedTable, before: 'thematicBreak' } },
  wraps: [['paragraph', withTableCaptions]],
  group: enhanceTables,
};
