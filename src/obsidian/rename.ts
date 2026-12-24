import { Modal, Setting, type Editor, type MarkdownFileInfo, type Plugin } from 'obsidian';
import type { DocumentModel, Span } from '../core/types';

export type AnalyzeDocument = (source: string) => DocumentModel | undefined;

export function registerRename(
  plugin: Plugin,
  analyze: AnalyzeDocument,
  enabled: () => boolean,
  options: {
    id: string;
    title: string;
    label: string;
    signal: string;
    at: (model: DocumentModel, offset: number) => { id: string; marker?: Span } | undefined;
    rename: (
      model: DocumentModel,
      id: string,
      title: string,
      analyze: AnalyzeDocument,
    ) => { changes: (Span & { text: string })[] } | { error: string };
  },
) {
  let dialog: Modal | undefined;
  plugin.register(() => dialog?.close());
  const renameAt = (focused: Editor, info: MarkdownFileInfo) => {
    const editor = info.editor ?? focused;
    if (!enabled() || !info.file || editor.listSelections().length !== 1) return;
    const source = editor.getValue();
    const cursor = editor.getCursor();
    if (!editor.getLine(cursor.line).includes(options.signal)) return;
    const document = analyze(source);
    const definition = document && options.at(document, editor.posToOffset(cursor));
    if (!document || !definition?.marker) return;
    const { from, to } = definition.marker;
    const path = info.file.path;
    return () => {
      dialog?.close();
      const modal = (dialog = new Modal(plugin.app));
      modal.setTitle(options.title);
      const field = new Setting(modal.contentEl).setName(options.label);
      let input!: HTMLInputElement;
      field.addText((text) => {
        text.setValue(source.slice(from, to));
        input = text.inputEl;
        input.setAttribute('aria-label', options.label);
      });
      const error = modal.contentEl.createDiv({ attr: { role: 'alert' } });
      const submit = () => {
        if (
          !enabled() ||
          info.file?.path !== path ||
          info.editor !== editor ||
          editor.getValue() !== source
        ) {
          error.setText('The note changed. Reopen the rename command.');
          return;
        }
        const plan = options.rename(document, definition.id, input.value.trim(), analyze);
        if ('error' in plan) {
          error.setText(plan.error);
          input.focus();
          return;
        }
        if (plan.changes.length)
          editor.transaction({
            changes: plan.changes.map(({ from, to, text }) => ({
              from: editor.offsetToPos(from),
              to: editor.offsetToPos(to),
              text,
            })),
          });
        modal.close();
      };
      field.addButton((button) => button.setButtonText('Rename').setCta().onClick(submit));
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        submit();
      });
      modal.onClose = () => {
        if (dialog === modal) dialog = undefined;
        modal.contentEl.empty();
      };
      modal.open();
      input.focus();
      input.select();
    };
  };
  plugin.addCommand({
    id: options.id,
    name: options.title,
    editorCheckCallback: (checking, editor, info) => {
      const rename = renameAt(editor, info);
      if (!rename) return false;
      if (!checking) rename();
      return true;
    },
  });
  plugin.registerEvent(
    plugin.app.workspace.on('editor-menu', (menu, editor, info) => {
      const rename = renameAt(editor, info);
      if (rename)
        menu.addItem((item) => item.setTitle(options.title).setIcon('pencil').onClick(rename));
    }),
  );
}
