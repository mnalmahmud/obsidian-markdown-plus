import { EditorSuggest, prepareSimpleSearch } from 'obsidian';
import type { Editor, EditorPosition, EditorSuggestContext, TFile } from 'obsidian';
import type { FeatureHost } from '../../view/feature';
import { propertyFile } from './properties';
import { propertyNames } from './property';

type Item = ReturnType<typeof propertyNames>[number];
const unfinished = /!\[\[([^[\]|#]*)#:([^[\]|#]*)$/;

/** The properties of the linked note, after `![[Note#:`. */
class PropertySuggestions extends EditorSuggest<Item> {
  onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null) {
    const match = unfinished.exec(editor.getLine(cursor.line).slice(0, cursor.ch));
    return (
      match && {
        start: { line: cursor.line, ch: cursor.ch - match[2].length },
        end: cursor,
        query: match[2],
      }
    );
  }
  getSuggestions({ editor, end, file, query }: EditorSuggestContext): Item[] {
    const match = unfinished.exec(editor.getLine(end.line).slice(0, end.ch)),
      target = match && propertyFile(this.app, match[1], file?.path ?? ''),
      search = prepareSimpleSearch(query);
    return propertyNames(target && this.app.metadataCache.getFileCache(target)?.frontmatter).filter(
      ({ name }) => !query || search(name),
    );
  }
  renderSuggestion(item: Item, element: HTMLElement) {
    element.createDiv({ text: item.name });
    if (item.text) element.createDiv({ text: item.text, cls: 'suggestion-note' });
  }
  selectSuggestion({ name }: Item) {
    if (!this.context) return;
    const { editor, start, end } = this.context,
      closed = editor.getLine(end.line).startsWith(']]', end.ch);
    editor.replaceRange(closed ? name : `${name}]]`, start, end);
    editor.setCursor({ line: start.line, ch: start.ch + name.length + 2 });
  }
}

export function suggestProperties(host: FeatureHost): void {
  const suggestions = new PropertySuggestions(host.app);
  host.registerEditorSuggest(suggestions);
  // Obsidian's link suggestions claim everything after `[[`, so these must be asked first.
  const suggests = (
    host.app.workspace as { editorSuggest?: { suggests?: EditorSuggest<unknown>[] } }
  ).editorSuggest?.suggests;
  const at = Array.isArray(suggests) ? suggests.indexOf(suggestions as EditorSuggest<unknown>) : -1;
  if (at > 0) suggests!.unshift(...suggests!.splice(at, 1));
}
