import type { PresentationPatch } from '../../view/patch';
let sequence = 0;
/** The classes of a table whose header cells have a `{width=30%}`. */
export const widthClasses = (table: HTMLElement): Record<string, boolean> => ({
  'markdown-plus-fixed-widths': !!table.querySelector('th[width]'),
  'markdown-plus-relative-widths': !!table.querySelector("th[width$='%']"),
});
/** Header IDs belong to this rendered table, including repeated embeds and multiple panes. */
export function tableHeaders(root: HTMLElement, patch: PresentationPatch): void {
  for (const table of [
    ...(root.matches('table.markdown-plus-table') ? [root] : []),
    ...root.querySelectorAll<HTMLElement>('table.markdown-plus-table'),
  ]) {
    const headers = [...table.querySelectorAll<HTMLTableCellElement>('thead th')].map((cell) => {
      const id = `markdown-plus-header-${++sequence}`;
      patch.attribute(cell, 'id', id);
      return {
        id,
        from: Number(cell.dataset.markdownPlusColumn ?? 0),
        to: Number(cell.dataset.markdownPlusColumn ?? 0) + cell.colSpan,
      };
    });
    for (const block of table.querySelectorAll(':is(td, th) > :is(p, ul, ol, pre, blockquote)'))
      patch.attribute(block.parentElement!, 'data-markdown-plus-blocks', '');
    for (const cell of table.querySelectorAll<HTMLTableCellElement>('tbody td,tfoot td')) {
      const from = Number(cell.dataset.markdownPlusColumn ?? 0),
        to = from + cell.colSpan;
      const ids = headers.filter((h) => h.from < to && h.to > from).map((h) => h.id);
      if (ids.length) patch.attribute(cell, 'headers', ids.join(' '));
    }
  }
}
