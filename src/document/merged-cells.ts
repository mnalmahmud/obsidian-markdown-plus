interface MergedCell {
  readonly row: number;
  readonly column: number;
  readonly width: number;
  readonly height: number;
}
const isMark = (text: string | undefined) => text === '<' || text === '^';

/**
 * In a pipe table, a cell that holds only `<` joins the cell on its left, and `^` the cell above.
 * Every other cell is in the result, with the number of columns and rows that it covers.
 */
export function mergedCells(texts: readonly (readonly (string | undefined)[])[]): MergedCell[] {
  return texts.flatMap((cells, row) =>
    cells.flatMap((text, column) => {
      if (isMark(text)) return [];
      let width = 1,
        height = 1;
      while (cells[column + width] === '<') width++;
      const joins = (below: number) =>
        texts[below]?.[column] === '^' &&
        cells
          .slice(column, column + width)
          .every((_, index) => isMark(texts[below][column + index]));
      // A header cell cannot reach into the body.
      while (row > 0 && joins(row + height)) height++;
      return [{ row, column, width, height }];
    }),
  );
}
