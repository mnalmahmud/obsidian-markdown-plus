import { EditorSuggest, prepareSimpleSearch } from 'obsidian';
import type { Editor, EditorPosition, EditorSuggestContext, TFile } from 'obsidian';
import type { FeatureHost } from '../../view/feature';
import { propertyNames } from './property';
import { cellNames } from './table';
import type { Tables } from './tables';
import { valueFile } from './values';

interface Item {
  readonly name: string;
  readonly text: string;
}
const unfinished = /!\[\[([^[\]|#]*)#(?:\^([\w-]+))?:([^[\]|#]*)$/;
const unfinishedRange = /\[\[([^[\]|#]*)#\^([\w-]+)\.\.(\^?[\w-]*)$/;

/**
 * The properties of the linked note after `![[Note#:`, the cells after `![[Note#^table:` and the
 * other block IDs after `![[Note#^first..`.
 */
class ValueSuggestions extends EditorSuggest<Item> {
  constructor(
    private readonly host: FeatureHost,
    private readonly tables: Tables,
  ) {
    super(host.app);
  }
  onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null) {
    const line = editor.getLine(cursor.line).slice(0, cursor.ch),
      match = unfinished.exec(line) ?? unfinishedRange.exec(line);
    return (
      match && {
        start: { line: cursor.line, ch: cursor.ch - match[3].length },
        end: cursor,
        query: match[3],
      }
    );
  }
  async getSuggestions({ editor, end, file, query }: EditorSuggestContext): Promise<Item[]> {
    const line = editor.getLine(end.line).slice(0, end.ch),
      range = unfinishedRange.exec(line),
      match = range ?? unfinished.exec(line),
      target = match && valueFile(this.app, match[1], file?.path ?? '');
    if (!target) return [];
    if (range) {
      const source = await this.app.vault.cachedRead(target),
        [, , first, typed] = range,
        { blocks, quoted } = (await this.host.documents.prepare(source)).anchors;
      return Object.entries({ ...quoted, ...blocks })
        .filter(([id]) => id !== first.toLowerCase() && `^${id}`.includes(typed.toLowerCase()))
        .sort(([, a], [, b]) => a.from - b.from)
        .map(([id, { from, to }]) => ({
          name: `^${id}`,
          text: source
            .slice(from, to)
            .replace(/^(?:[ \t]*>)+/gm, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 80),
        }));
    }
    const grid = match[2] ? await this.tables.current(target.path, match[2]) : undefined,
      search = prepareSimpleSearch(query);
    const items = match[2]
      ? grid
        ? cellNames(grid)
        : []
      : propertyNames(this.app.metadataCache.getFileCache(target)?.frontmatter);
    return items.filter(({ name }) => !query || search(name));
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

export function suggestValues(host: FeatureHost, tables: Tables): void {
  const suggestions = new ValueSuggestions(host, tables);
  host.registerEditorSuggest(suggestions);
  // Obsidian's link suggestions claim everything after `[[`, so these must be asked first.
  const suggests = (
    host.app.workspace as { editorSuggest?: { suggests?: EditorSuggest<unknown>[] } }
  ).editorSuggest?.suggests;
  const at = Array.isArray(suggests) ? suggests.indexOf(suggestions as EditorSuggest<unknown>) : -1;
  if (at > 0) suggests!.unshift(...suggests!.splice(at, 1));
}
