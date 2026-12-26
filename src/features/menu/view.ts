import { Menu, editorInfoField, type Editor, type MenuItem } from 'obsidian';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import type { Span } from '../../core/types';
import type { FeatureHost, ViewFeature } from '../../view/feature';
import { applyEdits, type TextEdit } from '../../view/insert';
import { captionEdits } from './captions';
import { cellAt, mergeEdits, pipeTable } from './cells';

/** The place of the last click. The cursor gets there after the menu opens, or never for an image. */
const clicked = new WeakMap<Editor, number>();

function addItems(
  host: FeatureHost,
  menu: Menu,
  editor: Editor,
  offset: number,
  cell?: { row: number; column: number },
) {
  const source = editor.getValue(),
    model = host.tryAnalyze(source);
  if (!model) return;
  const add = (title: string, icon: string, edits?: readonly TextEdit[], select?: Span) => {
    if (!edits) return;
    menu.addItem((item: MenuItem) =>
      item
        .setTitle(title)
        .setIcon(icon)
        .setSection('markdown-plus')
        .onClick(() => {
          if (editor.getValue() !== source) return;
          applyEdits(editor, edits);
          if (!select) return;
          editor.setSelection(editor.offsetToPos(select.from), editor.offsetToPos(select.to));
          editor.focus();
        }),
    );
  };
  const { caption, name } = captionEdits(model, offset);
  add('Add caption', 'lucide-captions', caption?.edits, caption?.select);
  add('Add block name', 'lucide-hash', name?.edits, name?.select);
  const inCode = model.protectedRanges.some(
    ({ kind, from, to }) =>
      ['code', 'math', 'comment'].includes(kind) && from < offset && offset < to,
  );
  const table = inCode ? undefined : pipeTable(source, offset),
    place = table && (cell ?? cellAt(table, offset));
  if (!table || !place) return;
  const { above, left, split } = mergeEdits(source, table, place.row, place.column);
  add('Merge with cell above', 'lucide-arrow-up-to-line', above);
  add('Merge with cell on the left', 'lucide-arrow-left-to-line', left);
  add('Split merged cell', 'lucide-table-cells-split', split);
}

export const menuView: ViewFeature = {
  name: 'menu',
  editor: (host) =>
    ViewPlugin.fromClass(
      class {
        private readonly remember = (event: MouseEvent) => {
          const target = event.target as HTMLElement,
            editor = this.editor(),
            widget = target.closest<HTMLElement>('[contenteditable]');
          // A table cell that is being edited has its own editor, which counts from its start.
          if (!editor || this.view.dom.closest('.cm-table-widget')) return;
          let place: number | null = null;
          if (!target.closest('td, th')?.querySelector('.cm-editor'))
            place =
              widget?.contentEditable === 'false' && this.view.contentDOM.contains(widget)
                ? this.view.posAtDOM(widget)
                : this.view.posAtCoords(event);
          if (place === null) clicked.delete(editor);
          else clicked.set(editor, place);
        };
        /** Obsidian shows its own menu for images, and for a cell that is not being edited. */
        private readonly extend = (event: MouseEvent) => {
          const target = event.target as HTMLElement,
            editor = this.editor(),
            cell = target.closest<HTMLTableCellElement>('td, th'),
            root = cell
              ? cell.closest<HTMLElement>('.cm-table-widget')
              : target.closest<HTMLElement>('.image-wrapper');
          if (!editor || !event.defaultPrevented || !root || !this.view.contentDOM.contains(root))
            return;
          if (cell?.querySelector('.cm-editor')) return;
          addItems(
            host,
            // The menu that Obsidian just made for this click.
            Menu.forEvent(event),
            editor,
            this.view.posAtDOM(root),
            cell
              ? {
                  row: (cell.parentElement as HTMLTableRowElement).rowIndex,
                  column: cell.cellIndex,
                }
              : undefined,
          );
        };
        constructor(private readonly view: EditorView) {
          view.dom.addEventListener('contextmenu', this.remember, true);
          view.dom.addEventListener('contextmenu', this.extend);
        }
        private editor() {
          return this.view.state.field(editorInfoField, false)?.editor;
        }
        destroy() {
          this.view.dom.removeEventListener('contextmenu', this.remember, true);
          this.view.dom.removeEventListener('contextmenu', this.extend);
        }
      },
    ),
  load: (host) =>
    host.registerEvent(
      host.app.workspace.on('editor-menu', (menu, focused, info) => {
        const editor = info.editor ?? focused;
        if (!host.ready || editor.listSelections().length !== 1) return;
        addItems(host, menu, editor, clicked.get(editor) ?? editor.posToOffset(editor.getCursor()));
        clicked.delete(editor);
      }),
    ),
};
