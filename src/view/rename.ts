import {
  ButtonComponent,
  Modal,
  displayTooltip,
  type Editor,
  type MarkdownFileInfo,
  type Plugin,
} from 'obsidian';
import type { DocumentModel, Span } from '../core/types';
import { applyEdits } from './insert';
import { nativeText } from './native-ui';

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
      // The same parts as in Obsidian's own dialog, which plugins can only use since 1.13.
      modal.containerEl.addClass('mod-confirmation');
      modal.modalEl.addClass('mod-file-rename');
      const input = modal.contentEl.createEl('textarea', {
        cls: 'rename-textarea',
        attr: { rows: '1', 'aria-label': options.label },
      });
      input.value = source.slice(from, to);
      const fail = (message: string) => {
        displayTooltip(input, message, { classes: ['mod-wide', 'mod-error'] });
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-description', message);
        input.focus();
      };
      // Obsidian leaves its error bubble open until the pointer moves.
      const clear = () => {
        input.ownerDocument.querySelector('.tooltip.mod-error')?.remove();
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-description');
      };
      input.addEventListener('input', clear);
      const submit = () => {
        if (
          !enabled() ||
          info.file?.path !== path ||
          info.editor !== editor ||
          editor.getValue() !== source
        ) {
          fail('The note changed. Reopen the rename command.');
          return;
        }
        const plan = options.rename(document, definition.id, input.value.trim(), analyze);
        if ('error' in plan) {
          fail(plan.error);
          return;
        }
        if (plan.changes.length) applyEdits(editor, plan.changes);
        modal.close();
      };
      const buttons = modal.modalEl.createDiv('modal-button-container');
      new ButtonComponent(buttons)
        .setButtonText(nativeText('dialogue.buttonSave', 'Save'))
        .setCta()
        .onClick(submit);
      new ButtonComponent(buttons)
        .setButtonText(nativeText('dialogue.buttonCancel', 'Cancel'))
        .setClass('mod-cancel')
        .onClick(() => modal.close());
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        submit();
      });
      modal.onClose = () => {
        if (dialog === modal) dialog = undefined;
        clear();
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
        menu.addItem((item) =>
          item
            .setTitle(options.title.replace('Rename', 'Rename this') + '...')
            .setSection('selection')
            .setIcon('lucide-edit-3')
            .onClick(rename),
        );
    }),
  );
}
