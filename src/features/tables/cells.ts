import { Component, editorLivePreviewField } from 'obsidian';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import type { BlockPlan, DocumentModel } from '../../core/types';
import { editorAnalysis } from '../../view/analysis';
import { widthClasses } from './reading';
import { mergedCell } from './syntax';

interface Host {
  analyze(source: string): DocumentModel;
  renderBlock(
    view: EditorView,
    root: HTMLElement,
    markup: BlockPlan,
    document: DocumentModel,
    component: Component,
    events: HTMLElement,
  ): Promise<void>;
  reportBlockError(error: unknown): void;
}
interface Cell {
  row: number;
  column: number;
  content: HTMLElement;
  restore?: () => void;
  wrapper?: HTMLElement;
}
interface Table {
  model: DocumentModel;
  markup: BlockPlan;
  component: Component;
  cells: Cell[];
  rendered?: HTMLTableElement;
}
const widget = '.cm-table-widget';

const changed = '[rowspan], [colspan], [width], [data-markdown-plus-class], .' + mergedCell;

/** Obsidian draws only the edited cell again, without the `{.red}` or `{width=30%}` typed there. */
function styleCell(cell: HTMLElement, source?: HTMLElement) {
  const width = source?.getAttribute('width') ?? null,
    before = cell.dataset.markdownPlusClass ?? '',
    after = source?.dataset.markdownPlusClass ?? '';
  if (cell.getAttribute('width') !== width) cell.setAttrs({ width });
  if (before === after) return;
  cell.classList.remove(...before.split(/\s+/).filter(Boolean));
  cell.classList.add(...after.split(/\s+/).filter(Boolean));
  cell.dataset.markdownPlusClass = after;
}

/** Join and color cells as in `rendered`. A table that is being edited shows every cell, `<` and `^` included. */
function shapeCells(root: HTMLElement, rendered?: HTMLTableElement) {
  const table = root.querySelector<HTMLTableElement>('table.table-editor');
  if (!table || (!rendered && !table.querySelector(`:is(${changed})`))) return;
  const editor = table.querySelector<HTMLElement>('.cm-content'),
    hidden = editor && !editor.getClientRects().length;
  [...table.rows].forEach((row, y) =>
    [...row.cells].forEach((cell, x) => {
      styleCell(cell, rendered?.rows[y]?.cells[x]);
      const source = editor ? undefined : rendered?.rows[y]?.cells[x];
      for (const name of ['rowSpan', 'colSpan'] as const)
        if (cell[name] !== (source?.[name] ?? 1)) cell[name] = source?.[name] ?? 1;
      cell.classList.toggle(mergedCell, !!source?.classList.contains(mergedCell));
    }),
  );
  for (const [name, on] of Object.entries(widthClasses(table))) table.classList.toggle(name, on);
  // Obsidian could not focus the editor of a cell that was hidden.
  if (hidden) editor.focus();
}

/** Native table widgets still own selection, editing, sizing and all table actions. */
export function nativeTableCells(host: Host) {
  const analysis = editorAnalysis(host);
  return ViewPlugin.fromClass(
    class {
      private tables = new Map<HTMLElement, Table>();
      private observer: MutationObserver;
      private active = true;
      constructor(readonly view: EditorView) {
        this.observer = new view.dom.ownerDocument.defaultView!.MutationObserver((records) => {
          if (
            records.some(
              ({ target, addedNodes, removedNodes }) =>
                (target as Element).closest?.(widget) ||
                [...addedNodes, ...removedNodes].some((node) =>
                  (node as Element).matches?.(widget),
                ),
            )
          )
            this.update();
        });
        this.observer.observe(view.contentDOM, { subtree: true, childList: true });
        this.update();
      }
      update() {
        const { view } = this;
        view.requestMeasure({
          key: this,
          read: () => {
            const model = view.state.field(analysis.field, false)?.document;
            if (!this.active || !view.state.field(editorLivePreviewField, false)) return [];
            // Keep the tables as they are while the note is analyzed again.
            if (!model) return;
            const plans = new Map(
              model.blocks.flatMap(({ markup }) =>
                markup.nativeTableCells && markup.tableStart !== undefined
                  ? [[view.state.doc.lineAt(markup.tableStart).from, markup] as const]
                  : [],
              ),
            );
            return [...view.contentDOM.querySelectorAll<HTMLElement>(widget)].flatMap((root) => {
              if (root.parentElement?.closest('.markdown-plus-block-preview, .internal-embed'))
                return [];
              const markup = plans.get(view.state.doc.lineAt(view.posAtDOM(root)).from);
              return [{ root, model, markup }];
            });
          },
          write: (entries) => {
            if (!entries) return;
            const seen = new Set(entries.flatMap(({ root, markup }) => (markup ? [root] : [])));
            for (const [root, entry] of this.tables) if (!seen.has(root)) this.release(root, entry);
            for (const { root, model, markup } of entries) {
              if (!markup) {
                shapeCells(root);
                continue;
              }
              const entry = this.tables.get(root);
              if (entry?.model === model && entry.markup === markup) this.present(root, entry);
              else {
                if (entry) this.release(root, entry);
                this.prepare(root, model, markup);
              }
            }
          },
        });
      }
      private prepare(root: HTMLElement, model: DocumentModel, markup: BlockPlan) {
        const component = new Component();
        component.load();
        const entry: Table = { model, markup, component, cells: [] };
        this.tables.set(root, entry);
        const rendered = createDiv();
        void host
          .renderBlock(this.view, rendered, markup, model, component, root)
          .then(() => {
            if (this.tables.get(root) !== entry) return;
            const table = rendered.querySelector('table');
            const required = markup.nativeTableCells!;
            if (!table || table.rows.length !== required.length) return;
            required.forEach((cells, row) =>
              cells.forEach((enhance, column) => {
                const source = table.rows[row].cells[column];
                if (!enhance || !source) return;
                const content = createSpan();
                content.append(...source.childNodes);
                entry.cells.push({ row, column, content });
              }),
            );
            entry.rendered = table;
            this.update();
          })
          .catch((error) => {
            if (this.tables.get(root) === entry) host.reportBlockError(error);
          });
      }
      private present(root: HTMLElement, entry: Table) {
        if (entry.rendered) shapeCells(root, entry.rendered);
        if (!entry.cells.length) return;
        const table = root.querySelector('table.table-editor');
        if (
          !table?.instanceOf(HTMLTableElement) ||
          table.rows.length !== entry.markup.nativeTableCells!.length
        )
          return;
        for (const part of entry.cells) {
          const wrapper = table.rows[part.row]?.cells[part.column]?.querySelector<HTMLElement>(
            ':scope > .table-cell-wrapper',
          );
          if (!wrapper || (wrapper === part.wrapper && part.content.parentElement === wrapper))
            continue;
          part.restore?.();
          const native = [...wrapper.childNodes];
          wrapper.replaceChildren(part.content);
          part.wrapper = wrapper;
          part.restore = () => {
            if (wrapper.childNodes.length === 1 && wrapper.firstChild === part.content)
              wrapper.replaceChildren(...native);
          };
        }
      }
      private release(root: HTMLElement, entry: Table) {
        this.tables.delete(root);
        for (const part of entry.cells) part.restore?.();
        entry.component.unload();
      }
      destroy() {
        this.active = false;
        this.observer.disconnect();
        for (const [root, entry] of this.tables) {
          this.release(root, entry);
          shapeCells(root);
        }
      }
    },
  );
}
