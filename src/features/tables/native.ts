import { tableBoundary, tableGroups, type TableBoundary, type TableGroup } from './sections';
import type { NativeNode } from '../../core/syntax';
import { nativeLinePoint, nativeBlockLines, type NativeBlockParser } from '../../core/fragments';
import { advancePoint, type SourcePoint } from '../../core/positions';
import { gridGeometry, simpleGeometry, visualLine } from './geometry';
import { parseAttributes, safeAttributes } from '../attributes/parse';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): SourcePoint };
const element = (
  tag: string,
  children: NativeNode[],
  properties: Record<string, unknown> = {},
): NativeNode => ({
  type: 'paragraph',
  data: { hName: tag, hProperties: properties },
  content: 'blocks',
  children,
});

export function extendedTable(sections: boolean) {
  return function (this: NativeBlockParser, eat: Eat, source: string, silent?: boolean) {
    if (!/^ {0,3}(?:\+(?:[-=:]+\+)+|[^\n]*\n(?:[^\n]*\n){0,10} *---)/.test(source)) return;
    const raw = source.split('\n'),
      indent = /^ */.exec(raw[0])![0].length;
    if (indent > 3) return;
    const start = eat.now(),
      origins: number[] = [],
      lines: ReturnType<typeof visualLine>[] = [],
      boundaries: TableBoundary[] = [];
    const grid = raw[0].trimStart().startsWith('+');
    for (let row = 0; row < raw.length; row++) {
      const normalized = raw[row]
        .slice(Math.min(indent, /^ */.exec(raw[row])![0].length))
        .trimEnd();
      const boundary = sections && tableBoundary(raw[row], nativeLinePoint(this, start, row));
      if (
        boundary &&
        (!grid ||
          (/^\+(?:[-=:]+\+)+$/.test(lines.at(-1)?.text ?? '') && /^\s*\|/.test(raw[row + 1] ?? '')))
      ) {
        boundaries.push(boundary);
        continue;
      }
      origins.push(row);
      lines.push(visualLine(normalized));
    }
    const geometry = grid ? gridGeometry(lines) : simpleGeometry(lines);
    if (!geometry) return;
    const last = origins[geometry.end],
      owned = boundaries.filter((boundary) => boundary.position.start.line <= start.line + last);
    if (
      owned.some((boundary) =>
        geometry.cells.some((cell) => {
          const from = start.line + origins[cell.lines[0].row],
            to = start.line + origins[cell.lines.at(-1)!.row];
          return from < boundary.position.start.line && to > boundary.position.start.line;
        }),
      )
    )
      return;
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
                origins[part.row],
                Math.min(indent, /^ */.exec(raw[origins[part.row]])![0].length) + from,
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
          const result = element(header ? 'th' : 'td', children, {
            'data-extended-markdown-column': String(cell.column),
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
      const origin = origins[geometry.rowLines[row]],
        from = nativeLinePoint(this, start, origin);
      const positions = cells.flatMap((cell) => (cell.position ? [cell.position] : []));
      const node = element('tr', cells);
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
        element(
          'colgroup',
          geometry.widths.map((w) =>
            element('col', [], { style: `width:${(w / columns) * 100}%` }),
          ),
        ),
      ];
    const groups = tableGroups(rows, kinds, owned);
    if (!groups) return;
    if (silent) return true;
    children.push(...groups);
    const consumed = offsets[last] + raw[last].length;
    const table = element('table', children, {
      className: 'extended-markdown-table',
      style: 'width:100%',
    });
    table.table = { kind: grid ? 'grid' : 'simple', columns: geometry.columns };
    table.presentation = { feature: 'tables', attributes: {}, hidden: [] };
    return eat(source.slice(0, consumed))(table);
  };
}

interface InlineParser {
  tokenizeInline(source: string, point: SourcePoint): NativeNode[];
}
/** Let the native paragraph tokenizer choose its boundary and parse inline content once. */
export function withTableCaptions(original: Function) {
  const tokenizer = function (this: InlineParser, eat: Eat, source: string, silent?: boolean) {
    const prefix = /^(?: {0,3})(?:[Tt]able:|:)[ \t]+/.exec(source)?.[0];
    if (!prefix) return Reflect.apply(original, this, [eat, source, silent]);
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
function nativePipe(node: NativeNode, boundaries: readonly TableBoundary[] = []): boolean {
  const align = (node as NativeNode & { align?: string[] }).align;
  const rows = (node.children ?? []).map((row, index) => ({
    ...element(
      'tr',
      (row.children ?? []).map((cell, column) => ({
        ...element(index === 0 ? 'th' : 'td', cell.children ?? [], {
          ...(index === 0 ? { scope: 'col' } : {}),
          'data-extended-markdown-column': String(column),
          ...(align?.[column] ? { style: `text-align:${align[column]}` } : {}),
        }),
        position: cell.position,
        content: 'inlines' as const,
      })),
    ),
    position: row.position,
  }));
  const groups = tableGroups(
    rows,
    rows.map((_row, index) => (index === 0 ? 'thead' : 'tbody')),
    boundaries,
  );
  if (!groups) return false;
  node.children = groups;
  const cells = !boundaries.length && rows.map((row) => row.children!.map(needsDocument));
  node.table = {
    kind: 'pipe',
    columns: align?.length ?? 0,
    sectioned: !!boundaries.length,
    ...(cells && cells.some((row) => row.some(Boolean)) ? { nativeCells: cells } : {}),
  };
  node.type = 'paragraph';
  node.content = 'blocks';
  node.data = {
    ...node.data,
    hName: 'table',
    hProperties: { ...node.data?.hProperties, className: 'extended-markdown-table' },
  };
  node.data.hProperties!['data-extended-markdown-table-line'] = String(
    rows[0]?.position?.start.line,
  );
  if (boundaries.length) {
    node.presentation = { feature: 'tables', attributes: {}, hidden: [] };
  }
  return true;
}

function markNativeCells(table: NativeNode) {
  const columns = (table as NativeNode & { align?: string[] }).align?.length;
  if (!columns) return;
  const cells = table.children?.map((row) => (row.children ?? []).map(needsDocument));
  if (!cells?.some((row) => row.some(Boolean))) return;
  // The native editor locates its table by AST type in its own isolated parse.
  table.table = { kind: 'pipe', columns, nativeCells: cells };
  table.presentation = { feature: 'tables', attributes: {}, hidden: [] };
}

/** Delegate pipe cells and header validation to the native parser after removing only IAL boundaries. */
export function sectionedPipeTable(
  this: NativeBlockParser,
  eat: Eat,
  source: string,
  silent?: boolean,
) {
  const first = source.slice(0, source.indexOf('\n') < 0 ? undefined : source.indexOf('\n'));
  if (!first.includes('|')) return;
  const start = eat.now(),
    rows: { text: string; point: SourcePoint }[] = [],
    boundaries: TableBoundary[] = [],
    raw: string[] = [],
    offsets: number[] = [];
  for (let offset = 0, row = 0; offset < source.length; row++) {
    const end = source.indexOf('\n', offset),
      line = source.slice(offset, end < 0 ? undefined : end);
    if (!line.trim()) break;
    const point = nativeLinePoint(this, start, row),
      boundary = tableBoundary(line, point);
    if (boundary) {
      if (row < 2) return;
      boundaries.push(boundary);
    } else {
      if (!line.includes('|')) break;
      rows.push({ text: line, point });
    }
    raw.push(line);
    offsets.push(offset);
    if (end < 0) break;
    offset = end + 1;
  }
  if (!boundaries.length) return;
  const table = nativeBlockLines(this, rows)[0];
  if (table?.type !== 'table' || table.position?.start.line !== start.line) return;
  const last = table.position.end.line - start.line;
  const owned = boundaries.filter(
    (boundary) => boundary.position.start.line <= table.position!.end.line,
  );
  if (!owned.length || !nativePipe(table, owned)) return;
  if (silent) return true;
  return eat(source.slice(0, offsets[last] + raw[last].length))(table);
}

/** Live Preview's native table compiler receives the table source by itself. */
function needsDocument(node: NativeNode): boolean {
  return !!(
    node.type === 'footnoteReference' ||
    node.type === 'footnote' ||
    node.type === 'extendedAttributes' ||
    node.citation ||
    node.exampleReference ||
    node.glossary ||
    node.substitution ||
    node.children?.some(needsDocument)
  );
}

export function enhanceTables(root: NativeNode): void {
  if (
    !root.children ||
    ['code', 'inlineCode', 'html', 'comment', 'math', 'inlineMath', 'yaml'].includes(root.type)
  )
    return;
  root.children.forEach(enhanceTables);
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
    caption.data = { hName: 'caption', hProperties: { className: 'extended-markdown-caption' } };
    caption.content = undefined;
    if (table.table?.kind === 'pipe' && !table.table.sectioned) {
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
