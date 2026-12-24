import { Notice, type Editor, type MarkdownFileInfo, type Plugin } from 'obsidian';
import { registerRename, type AnalyzeDocument } from '../../view/rename';
import { copyWithFootnotes, pasteWithFootnotes } from './clipboard-text';
import { footnoteJump, renumberFootnotes } from './numbering-text';
import { footnoteAt, renameFootnote } from './rename-text';

export function registerFootnoteActions(
  plugin: Plugin,
  analyze: AnalyzeDocument,
  enabled: () => boolean,
) {
  registerRename(plugin, analyze, enabled, {
    id: 'rename-footnote',
    title: 'Rename footnote',
    label: 'Footnote ID',
    signal: '[^',
    at: footnoteAt,
    rename: renameFootnote,
  });
  // Obsidian already has a command that inserts a footnote.
  plugin.addCommand({
    id: 'jump-footnote',
    name: 'Jump between footnote reference and text',
    editorCheckCallback: (checking, editor) => {
      if (!enabled() || editor.listSelections().length !== 1) return false;
      const model = analyze(editor.getValue());
      const target = model && footnoteJump(model, editor.posToOffset(editor.getCursor()));
      if (target === undefined) return false;
      if (!checking) {
        const position = editor.offsetToPos(target);
        editor.setCursor(position);
        editor.scrollIntoView({ from: position, to: position }, true);
      }
      return true;
    },
  });
  plugin.addCommand({
    id: 'renumber-footnotes',
    name: 'Renumber footnotes',
    editorCheckCallback: (checking, editor) => {
      if (!enabled() || !editor.getValue().includes('[^')) return false;
      if (checking) return true;
      const model = analyze(editor.getValue());
      if (!model) return true;
      const plan = renumberFootnotes(model, analyze);
      if ('error' in plan) new Notice(plan.error);
      else if (!plan.changes.length) new Notice('The footnotes are already in order.');
      else
        editor.transaction({
          changes: plan.changes.map(({ from, to, text }) => ({
            from: editor.offsetToPos(from),
            to: editor.offsetToPos(to),
            text,
          })),
        });
      return true;
    },
  });
  const clipboardText = (editor: Editor) => {
    if (!enabled() || editor.listSelections().length !== 1 || !editor.getSelection().includes('[^'))
      return;
    const model = analyze(editor.getValue());
    if (model)
      return copyWithFootnotes(
        model,
        editor.posToOffset(editor.getCursor('from')),
        editor.posToOffset(editor.getCursor('to')),
      );
  };
  const copy = async (text: string) => {
    try {
      await activeWindow.navigator.clipboard.writeText(text);
    } catch {
      new Notice('Could not copy Markdown with footnotes.');
    }
  };
  plugin.addCommand({
    id: 'copy-with-footnotes',
    name: 'Copy with footnotes',
    editorCheckCallback: (checking, editor) => {
      const text = clipboardText(editor);
      if (!text) return false;
      if (!checking) void copy(text);
      return true;
    },
  });
  const paste = async (editor: Editor, info: MarkdownFileInfo) => {
    const path = info.file?.path;
    const source = editor.getValue();
    const selected = () => ({
      from: editor.posToOffset(editor.getCursor('from')),
      to: editor.posToOffset(editor.getCursor('to')),
    });
    const selection = selected();
    try {
      const clipboard = await activeWindow.navigator.clipboard.readText();
      const current = selected();
      if (
        !enabled() ||
        !path ||
        info.file?.path !== path ||
        info.editor !== editor ||
        editor.getValue() !== source ||
        editor.listSelections().length !== 1 ||
        current.from !== selection.from ||
        current.to !== selection.to
      )
        return;
      const plan = pasteWithFootnotes(analyze, source, selection, clipboard);
      if (!plan) {
        new Notice('Clipboard text has no footnotes that can be pasted here.');
        return;
      }
      const line = editor.offsetToPos(selection.from);
      const parts = plan.edits[0].text.slice(0, plan.cursor - selection.from).split('\n');
      editor.transaction(
        {
          changes: plan.edits.map(({ from, to, text }) => ({
            from: editor.offsetToPos(from),
            to: editor.offsetToPos(to),
            text,
          })),
          selection: {
            from: {
              line: line.line + parts.length - 1,
              ch: parts.at(-1)!.length + (parts.length === 1 ? line.ch : 0),
            },
          },
        },
        'paste',
      );
    } catch {
      new Notice('Could not paste Markdown with footnotes.');
    }
  };
  plugin.addCommand({
    id: 'paste-with-footnotes',
    name: 'Paste with footnotes',
    editorCheckCallback: (checking, editor, info) => {
      if (!enabled() || editor.listSelections().length !== 1) return false;
      if (!checking) void paste(editor, info);
      return true;
    },
  });
  plugin.registerEvent(
    plugin.app.workspace.on('editor-menu', (menu, editor, info) => {
      const text = clipboardText(editor);
      if (text)
        menu.addItem((item) =>
          item
            .setTitle('Copy with footnotes')
            .setIcon('copy')
            .setSection('clipboard')
            .onClick(() => void copy(text)),
        );
      if (enabled() && editor.listSelections().length === 1)
        menu.addItem((item) =>
          item
            .setTitle('Paste with footnotes')
            .setIcon('clipboard-paste')
            .setSection('clipboard')
            .onClick(() => void paste(editor, info)),
        );
    }),
  );
}
