export type ColumnEdit =
  | { type: 'insert'; at: number }
  | { type: 'remove'; at: number }
  | { type: 'move'; at: number; to: number }
  | { type: 'align'; at: number; align: 'left' | 'center' | 'right' | 'default' };

export function pipeRow(source: string) {
  const start = source.trimStart();
  const content = start.trimEnd();
  const indent = source.length - start.length;
  const pipes = Array.from(content.matchAll(/\\[^\r\n]|\|/g))
    .filter(([token]) => token === '|')
    .map(({ index }) => index);
  if (!pipes.length) return;
  const leading = pipes[0] === 0;
  const trailing = pipes.at(-1) === content.length - 1;
  const cuts = [
    leading ? 0 : -1,
    ...pipes.slice(leading ? 1 : 0, trailing ? -1 : undefined),
    trailing ? content.length - 1 : content.length,
  ];
  const cells = cuts.slice(1).map((end, i) => ({
    from: indent + cuts[i] + 1,
    to: indent + end,
  }));
  return { cells, leading, trailing, indent, end: indent + content.length };
}

/** Retain cell source, including spacing and escaped pipes. */
export function editPipeColumn(
  source: string,
  columns: number,
  edit: ColumnEdit,
  divider: boolean,
): string | undefined {
  if (edit.type === 'align' && !divider) return source;
  const row = pipeRow(source);
  if (!row) return;
  const { leading, trailing } = row;
  const cells = row.cells.map(({ from, to }) => source.slice(from, to));
  const empty = divider ? ' --- ' : '   ';
  if (divider && (cells.length !== columns || cells.some((cell) => !/^\s*:?--+:?\s*$/.test(cell))))
    return;
  while (cells.length < columns) cells.push(empty);
  switch (edit.type) {
    case 'insert':
      cells.splice(edit.at, 0, empty);
      break;
    case 'remove':
      cells.splice(edit.at, 1);
      break;
    case 'move': {
      const [cell] = cells.splice(edit.at, 1);
      cells.splice(edit.to, 0, cell);
      break;
    }
    case 'align':
      cells[edit.at] = cells[edit.at].replace(
        /^(\s*):?(-+):?(\s*)$/,
        (_, before, dash, after) =>
          before +
          (edit.align === 'left' || edit.align === 'center' ? ':' : '') +
          dash +
          (edit.align === 'right' || edit.align === 'center' ? ':' : '') +
          after,
      );
      break;
  }
  return (
    source.slice(0, row.indent) +
    (leading || cells.length === 1 ? '|' : '') +
    cells.join('|') +
    (trailing || cells.length === 1 ? '|' : '') +
    source.slice(row.end)
  );
}
