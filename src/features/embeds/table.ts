/** A rendered table. A merged cell stands at every place that it covers. */
export interface Grid {
  readonly head: readonly HTMLElement[];
  readonly rows: readonly (readonly HTMLElement[])[];
}

export function tableGrid(table: HTMLTableElement): Grid | undefined {
  const places: HTMLElement[][] = [];
  const rows = [...table.rows];
  rows.forEach((row, y) => {
    let x = 0;
    for (const cell of row.cells) {
      if (cell.classList.contains('extended-markdown-merged-cell')) continue;
      while (places[y]?.[x]) x++;
      for (let below = y; below < Math.min(rows.length, y + cell.rowSpan); below++)
        for (let right = x; right < x + cell.colSpan; right++) (places[below] ??= [])[right] = cell;
    }
  });
  const headers = rows.filter((row) => row.parentElement?.tagName === 'THEAD').length;
  return headers ? { head: places[headers - 1], rows: places.slice(headers) } : undefined;
}

/** What a link can hold of the text in a cell. */
const label = (cell: HTMLElement | undefined) =>
  (cell?.textContent ?? '')
    .replace(/[[\]|#^\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** `name` is a list of these texts with dots between them. The texts can hold dots too. */
function names(name: string, texts: readonly string[]): boolean {
  return texts.some(
    (text) =>
      text &&
      (name === text || (name.startsWith(`${text}.`) && names(name.slice(text.length + 1), texts))),
  );
}

/** `Total.Count` is the cell of the row "Total" in the column "Count". More cells can narrow it. */
export function findCells({ head, rows }: Grid, name: string): HTMLElement[] {
  const wanted = name.trim().toLowerCase(),
    found = new Set<HTMLElement>();
  const columns = head.flatMap((cell, column) => {
    const text = label(cell).toLowerCase();
    return text && wanted.endsWith(`.${text}`)
      ? [{ column, row: wanted.slice(0, -text.length - 1) }]
      : [];
  });
  for (const cells of columns.length ? rows : []) {
    const texts = cells.map((cell) => label(cell).toLowerCase()),
      first = texts[0];
    for (const { column, row } of columns)
      if (
        first &&
        cells[column] &&
        (row === first ||
          (row.startsWith(`${first}.`) && names(row.slice(first.length + 1), texts)))
      )
        found.add(cells[column]);
  }
  return [...found];
}

/** The shortest name that leads to this place only. */
export function cellName(grid: Grid, row: number, column: number): string | undefined {
  const cells = grid.rows[row] ?? [],
    end = label(grid.head[column]);
  if (!label(cells[0]) || !end) return;
  let start = label(cells[0]);
  for (let next = 1; ; next++) {
    const name = `${start}.${end}`,
      found = findCells(grid, name);
    if (found.length === 1 && found[0] === cells[column]) return name;
    if (next >= cells.length) return;
    if (next !== column && label(cells[next])) start += `.${label(cells[next])}`;
  }
}

/** Every cell that a link can name, with its text. */
export function cellNames(grid: Grid): { name: string; text: string }[] {
  const seen = new Set<HTMLElement>();
  return grid.rows.flatMap((cells, row) =>
    cells.flatMap((cell, column) => {
      const name = column && !seen.has(cell) ? cellName(grid, row, column) : undefined;
      seen.add(cell);
      return name ? [{ name, text: cell.textContent?.trim() ?? '' }] : [];
    }),
  );
}

/**
 * The name of the same place after somebody edited the text of cells. Nothing when the table has
 * another shape, or when the new text cannot name the place yet.
 */
export function renamedCell(before: Grid, after: Grid, name: string): string | undefined {
  const [cell, ...others] = findCells(before, name);
  if (!cell || others.length) return;
  if (before.rows.length !== after.rows.length || before.head.length !== after.head.length) return;
  const row = before.rows.findIndex((cells) => cells.includes(cell)),
    column = before.rows[row].indexOf(cell),
    found = findCells(after, name);
  return found.length === 1 && found[0] === after.rows[row][column]
    ? name
    : cellName(after, row, column);
}
