import { plainLabel } from '../../core/labels';
import type { NativeNode } from '../../core/syntax';

const formula = /^=(sum|average|min|max|count)(?:\((above|left)\))?$/i;
type Direction = 'above' | 'left';
interface Amount {
  value: number;
  decimals: number;
  grouping: string;
  prefix: string;
  suffix: string;
}

/** The only text of a cell, also inside bold or italics. */
function onlyText(cell: NativeNode): NativeNode | undefined {
  let node: NativeNode | undefined = cell;
  while (node?.children) node = node.children.length === 1 ? node.children[0] : undefined;
  return node?.type === 'text' ? node : undefined;
}

const parts = /^([^\p{L}\p{N}.,]*|[A-Z]{3} ?)(\d(?:[\d.,'’\u00a0\u202f ]*\d)?)(\D*)$/u;

/** `1.234,50` when the numbers of this column use a comma for decimals. */
function decimalSign(texts: readonly string[]): string {
  for (const text of texts) {
    const signs = parts.exec(text)?.[2].replace(/[^.,]/g, '') ?? '';
    if (signs.includes('.') && signs.includes(',')) return signs.at(-1)!;
  }
  return texts.some((text) => /^[^,]*,(?!\d{3}(?!\d))\d+\D*$/.test(text)) ? ',' : '.';
}
function amount(text: string, decimal: string): Amount | undefined {
  const match = parts.exec(text);
  if (!match) return;
  const [whole, fraction = '', ...rest] = match[2].split(decimal);
  if (rest.length) return;
  const negative = /[-−]/.test(match[1]);
  return {
    value: (negative ? -1 : 1) * Number(whole.replace(/\D/g, '') + '.' + (fraction || '0')),
    decimals: fraction.length,
    grouping: /\D/.exec(whole)?.[0] ?? '',
    prefix: match[1].replace(/[-−+]/g, ''),
    suffix: match[3],
  };
}

const calculate: Record<string, (values: number[]) => number> = {
  sum: (values) => values.reduce((total, value) => total + value, 0),
  average: (values) => values.reduce((total, value) => total + value, 0) / values.length,
  min: (values) => Math.min(...values),
  max: (values) => Math.max(...values),
};

/** The result looks like the numbers that it comes from: the same currency, unit and separators. */
function result(name: string, texts: readonly string[]): string {
  const filled = texts.filter(Boolean);
  if (name === 'count') return String(filled.length);
  const decimal = decimalSign(filled),
    amounts = filled.flatMap((text) => amount(text, decimal) ?? []);
  if (!amounts.length) return name === 'sum' ? '0' : '–';
  const shared = (key: 'prefix' | 'suffix') =>
    amounts.every((each) => each[key] === amounts[0][key]) ? amounts[0][key] : '';
  const value = calculate[name](amounts.map((each) => each.value)),
    decimals = Math.max(...amounts.map((each) => each.decimals)),
    // An average can need more decimals than its numbers have.
    fixed = Math.abs(value).toFixed(
      name === 'average' && !Number.isInteger(value) ? Math.max(decimals, 2) : decimals,
    ),
    [whole, fraction] = fixed.split('.'),
    grouping = amounts.find((each) => each.grouping)?.grouping ?? '';
  return (
    (value < 0 && Number(fixed) ? '-' : '') +
    shared('prefix') +
    whole.replace(/\B(?=(?:\d{3})+$)/g, grouping) +
    (fraction ? decimal + fraction : '') +
    shared('suffix')
  );
}

/**
 * `=sum` in a cell shows the sum of the numbers above it, and `=sum(left)` of those on its left.
 * It skips other results in the same direction, so a table can have subtotals.
 */
export function calculateCells(rows: readonly NativeNode[][]): void {
  const cells = rows.map((row, y) =>
    row.map((cell) => {
      const label = plainLabel(cell).trim(),
        match = y ? formula.exec(label) : null,
        text = match && onlyText(cell);
      return {
        cell,
        label,
        text,
        name: text ? match[1].toLowerCase() : '',
        direction: text ? ((match[2]?.toLowerCase() ?? 'above') as Direction) : undefined,
      };
    }),
  );
  // Row by row, from the left, every formula only needs cells that are ready.
  cells.forEach((row, y) =>
    row.forEach((entry, x) => {
      if (!entry.text) return;
      const { direction } = entry,
        used =
          direction === 'left'
            ? row.slice(0, x)
            : cells.slice(1, y).flatMap((above) => above[x] ?? []);
      entry.label = result(
        entry.name,
        used.filter((other) => other.direction !== direction).map((other) => other.label),
      );
      entry.text.value = entry.label;
      entry.cell.computed = true;
    }),
  );
}
