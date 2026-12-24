import {
  EditorSuggest,
  prepareSimpleSearch,
  type App,
  type Editor,
  type EditorPosition,
  type EditorSuggestContext,
  type TFile,
} from 'obsidian';
import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { DocumentService } from '../../document/service';
import {
  completionTrigger,
  completionAllowed,
  completionCandidates,
  completionEdit,
  type Completion,
  type CompletionTrigger,
} from './completion';
import type { FeatureHost, ViewFeature } from '../../view/feature';

function insideNativeLiteral(editor: Editor, cursor: EditorPosition, trigger: CompletionTrigger) {
  const state = (editor as Editor & { cm?: { state?: EditorState } }).cm?.state;
  if (!state) return false;
  const offset = editor.posToOffset(cursor);
  if (offset < 1 || offset > state.doc.length || !syntaxTreeAvailable(state, offset)) return false;
  const token = syntaxTree(state).resolveInner(offset - 1, 1);
  if (token.from >= offset || token.to < offset) return false;
  const names = new Set(token.type.name.split('_'));
  if (names.has('inline-code') || names.has('hmd-internal-link') || names.has('url')) return true;
  if (!names.has('hmd-codeblock') && !names.has('line-HyperMD-codeblock')) return false;
  // Fenced code headers can declare extension attributes.
  return (
    trigger.family !== 'attributes' || !/^[> \t]*(?:`{3,}|~{3,})/.test(editor.getLine(cursor.line))
  );
}

/** All extension completions share the native UI and one source/version check. */
class MarkdownSuggestions extends EditorSuggest<Completion> {
  private request = 0;
  constructor(
    app: App,
    private documents: DocumentService,
    private resources: FeatureHost['citations'],
  ) {
    super(app);
  }
  onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null) {
    const trigger = completionTrigger(editor.getLine(cursor.line).slice(0, cursor.ch));
    return trigger && !insideNativeLiteral(editor, cursor, trigger)
      ? { start: { line: cursor.line, ch: trigger.from }, end: cursor, query: trigger.query }
      : null;
  }
  async getSuggestions(context: EditorSuggestContext): Promise<Completion[]> {
    const request = ++this.request,
      editor = context.editor,
      trigger = completionTrigger(editor.getLine(context.end.line).slice(0, context.end.ch));
    if (!trigger || insideNativeLiteral(editor, context.end, trigger)) return [];
    const active = trigger.family === 'footnotes' ? this.app.workspace.activeEditor : undefined;
    const documentEditor =
      active?.file && active.file.path === context.file?.path ? (active.editor ?? editor) : editor;
    const source = documentEditor.getValue();
    const offset =
      documentEditor === editor
        ? editor.posToOffset(context.end)
        : documentEditor.posToOffset(documentEditor.getCursor());
    const current = () => {
      const cursor = editor.getCursor();
      return (
        request === this.request &&
        documentEditor.getValue() === source &&
        (documentEditor === editor || this.app.workspace.activeEditor?.editor === documentEditor) &&
        cursor.line === context.end.line &&
        cursor.ch === context.end.ch
      );
    };
    const model = await this.documents.prepare(source);
    if (!current() || !completionAllowed(model, offset, trigger)) return [];
    const resources =
      trigger.family === 'references' ? await this.resources.prepare(source) : undefined;
    if (!current()) return [];
    const search = prepareSimpleSearch(trigger.query.replace(/^\{/, ''));
    return completionCandidates(trigger, model, (text) => search(text)?.score, resources?.items);
  }
  renderSuggestion(item: Completion, element: HTMLElement) {
    element.createDiv({ text: item.label });
    if (item.description) element.createDiv({ text: item.description, cls: 'suggestion-note' });
  }
  selectSuggestion(item: Completion) {
    const context = this.context;
    if (!context) return;
    const editor = context.editor,
      cursor = editor.getCursor(),
      line = editor.getLine(cursor.line),
      trigger = completionTrigger(line.slice(0, cursor.ch));
    if (
      !trigger ||
      trigger.family !== item.family ||
      cursor.line !== context.end.line ||
      cursor.ch !== context.end.ch ||
      trigger.from !== context.start.ch ||
      trigger.query !== context.query
    )
      return;
    const edit = completionEdit(line, cursor.ch, trigger, item);
    editor.replaceRange(
      edit.text,
      { line: cursor.line, ch: edit.from },
      { line: cursor.line, ch: edit.to },
    );
    if (edit.caret !== undefined) editor.setCursor({ line: cursor.line, ch: edit.caret });
  }
}

export const completionView: ViewFeature = {
  name: 'completion',
  load: (host) =>
    host.registerEditorSuggest(new MarkdownSuggestions(host.app, host.documents, host.citations)),
};
