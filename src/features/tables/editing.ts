import { Menu } from 'obsidian';
import { EditorView } from '@codemirror/view';
import type { BlockPlan, DocumentModel } from '../../core/types';
import { editPipeColumn, pipeRow, type ColumnEdit } from './columns';

function locateCell(
  target: EventTarget | null,
  view: EditorView,
  root: HTMLElement,
  markup: BlockPlan,
  original: DocumentModel,
  currentDocument: () => DocumentModel,
) {
  const cell = (target as Element | null)?.closest?.<HTMLTableCellElement>('td, th');
  const table = cell?.closest<HTMLTableElement>('table[data-extended-markdown-table-line]');
  if (
    !cell ||
    !table ||
    cell.closest('table') !== table ||
    table.closest('.extended-markdown-block-preview') !== root ||
    table.closest('.internal-embed') !== root.closest('.internal-embed') ||
    view.state.readOnly ||
    view.composing
  )
    return;
  const { state } = view;
  const oldLine = original.lineOffsets.findLastIndex((offset) => offset <= markup.from);
  const line = state.doc.lineAt(view.posAtDOM(root));
  const delta = line.from - original.lineOffsets[oldLine];
  const start = markup.from + delta,
    end = markup.to + delta;
  if (state.doc.sliceString(start, end) !== original.source.slice(markup.from, markup.to)) return;
  const document = currentDocument();
  const tableLine = Number(table.dataset.extendedMarkdownTableLine) + line.number - oldLine - 1;
  const plan = document.markup.find(
    (mark) => mark.pipeTable?.line === tableLine && mark.from >= start && mark.to <= end,
  )?.pipeTable;
  const bodies = plan?.groups.filter(({ kind }) => kind === 'tbody');
  if (!plan || table.tBodies.length !== bodies?.length) return;
  const row = cell.parentElement as HTMLTableRowElement;
  const body = row.parentElement as HTMLTableSectionElement;
  const group =
    body === table.tHead
      ? plan.groups.find(({ kind }) => kind === 'thead')
      : body === table.tFoot
        ? plan.groups.find(({ kind }) => kind === 'tfoot')
        : bodies[Array.from(table.tBodies).indexOf(body)];
  if (!group || body.rows.length !== group.rows.length) return;
  const index = row.sectionRowIndex;
  return { cell, table, body, plan, group, index, bodies, state };
}

function revealCell(view: EditorView, located: NonNullable<ReturnType<typeof locateCell>>) {
  const { state, group, index, cell } = located;
  const row = group.rows[index];
  if (!row || view.state.doc !== state.doc || view.state.readOnly || view.composing) return;
  const line = state.doc.line(row.line);
  const start = line.from + row.column - 1;
  const text = state.doc.sliceString(start, line.to);
  const range = pipeRow(text)?.cells[cell.cellIndex];
  const raw = range ? text.slice(range.from, range.to) : '';
  const value = raw.trim();
  const anchor = range
    ? start + range.from + (value ? raw.indexOf(value) : Math.floor(raw.length / 2))
    : line.to;
  view.focus();
  view.dispatch({
    selection: { anchor, head: anchor + value.length },
    effects: EditorView.scrollIntoView(anchor),
  });
}

export function editSectionedCell(
  event: MouseEvent,
  view: EditorView,
  root: HTMLElement,
  markup: BlockPlan,
  original: DocumentModel,
  currentDocument: () => DocumentModel,
) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
    return;
  const interactive = (event.target as Element | null)?.closest?.(
    'a, button, input, [contenteditable="true"]',
  );
  if (interactive && root.contains(interactive)) return;
  const located = locateCell(event.target, view, root, markup, original, currentDocument);
  if (!located) return;
  event.preventDefault();
  event.stopPropagation();
  revealCell(view, located);
}

/** Native table menus remain responsible for contiguous pipe tables. */
export function pipeTableMenu(
  event: MouseEvent,
  view: EditorView,
  root: HTMLElement,
  markup: BlockPlan,
  original: DocumentModel,
  currentDocument: () => DocumentModel,
) {
  const located = locateCell(event.target, view, root, markup, original, currentDocument);
  if (!located) return;
  const { cell, table, body, plan, group, index, bodies, state } = located;
  const lines = group.rows.map(({ line }) => state.doc.line(line));
  const first = lines[0],
    last = lines.at(-1)!;
  if (
    !first ||
    last.number - first.number !== lines.length - 1 ||
    index < 0 ||
    index >= lines.length
  )
    return;
  const texts = lines.map(({ text }) => text);
  const select = (changed: string[]) => {
    if (
      view.state.doc !== state.doc ||
      view.composing ||
      view.state.readOnly ||
      (changed.length === texts.length && changed.every((text, i) => text === texts[i]))
    )
      return;
    view.dispatch({
      changes: { from: first.from, to: last.to, insert: changed.join('\n') },
      userEvent: 'input.table',
    });
  };
  const add = (at: number) => {
    const prefix = texts[index].slice(0, group.rows[index].column - 1);
    if (!/^[> \t]*$/.test(prefix)) return;
    const changed = texts.slice();
    changed.splice(at, 0, prefix + '|' + '   |'.repeat(plan.columns));
    select(changed);
  };
  const move = (at: number) => {
    const changed = texts.slice();
    [changed[at], changed[index]] = [changed[index], changed[at]];
    select(changed);
  };
  const sort = (direction: 1 | -1) => {
    const column = cell.cellIndex;
    const collator = new Intl.Collator(undefined, { numeric: true });
    const rows = Array.from(body.rows, (row, i) => ({
      text: texts[i],
      key: row.cells[column]?.textContent?.trim() ?? '',
    }));
    rows.sort((a, b) => direction * collator.compare(a.key, b.key));
    select(rows.map(({ text }) => text));
  };
  const remove = () => {
    if (lines.length > 1) return select(texts.filter((_line, i) => i !== index));
    if (view.state.doc !== state.doc || view.composing || view.state.readOnly) return;
    const from = state.doc.line(group.boundary ?? first.number).from;
    const to = last.number < state.doc.lines ? last.to + 1 : last.to;
    view.dispatch({ changes: { from, to }, userEvent: 'delete.table' });
  };
  const menu = Menu.forEvent(event).setParentElement(root);
  const action = (title: string, icon: string, callback: () => void, disabled = false) =>
    menu.addItem((item) =>
      item.setTitle(title).setIcon(icon).setDisabled(disabled).onClick(callback),
    );
  action('Edit cell', 'pencil', () => revealCell(view, located));
  if (group.kind === 'tbody') {
    action('Insert row above', 'arrow-up', () => add(index));
    action('Insert row below', 'arrow-down', () => add(index + 1));
    action('Move row up', 'arrow-up', () => move(index - 1), index === 0);
    action('Move row down', 'arrow-down', () => move(index + 1), index === lines.length - 1);
    action('Sort ascending', 'arrow-down-a-z', () => sort(1), lines.length < 2);
    action('Sort descending', 'arrow-down-z-a', () => sort(-1), lines.length < 2);
    action(
      'Delete row',
      'trash-2',
      remove,
      !group.boundary && bodies.length === 1 && !table.tFoot && lines.length === 1,
    );
  }
  const at = cell.cellIndex;
  if (at < 0 || at >= plan.columns) return;
  const editColumn = (edit: ColumnEdit) => {
    if (view.state.doc !== state.doc || view.composing || view.state.readOnly) return;
    const divider = plan.line + 1;
    const dividerLine = state.doc.line(divider);
    const dividerFrom = /^[> \t]*/.exec(dividerLine.text)![0].length;
    const rows = [
      ...plan.groups.flatMap(({ rows }) => rows),
      { line: divider, column: dividerFrom + 1 },
    ];
    const changes = [];
    for (const row of rows.sort((a, b) => a.line - b.line)) {
      const line = state.doc.line(row.line);
      const from = line.from + row.column - 1;
      if (from < line.from || from >= line.to) return;
      const source = state.doc.sliceString(from, line.to);
      const insert = editPipeColumn(source, plan.columns, edit, row.line === divider);
      if (insert === undefined) return;
      if (insert !== source) changes.push({ from, to: line.to, insert });
    }
    if (changes.length) view.dispatch({ changes, userEvent: 'input.table' });
  };
  action('Insert column left', 'arrow-left', () => editColumn({ type: 'insert', at }));
  action('Insert column right', 'arrow-right', () => editColumn({ type: 'insert', at: at + 1 }));
  action(
    'Move column left',
    'arrow-left',
    () => editColumn({ type: 'move', at, to: at - 1 }),
    at === 0,
  );
  action(
    'Move column right',
    'arrow-right',
    () => editColumn({ type: 'move', at, to: at + 1 }),
    at === plan.columns - 1,
  );
  action('Delete column', 'trash-2', () => editColumn({ type: 'remove', at }), plan.columns === 1);
  for (const [align, title, icon] of [
    ['left', 'Align column left', 'align-left'],
    ['center', 'Center column', 'align-center'],
    ['right', 'Align column right', 'align-right'],
    ['default', 'Clear column alignment', 'align-justify'],
  ] as const)
    action(title, icon, () => editColumn({ type: 'align', at, align }));
}
