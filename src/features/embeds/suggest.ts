import { EditorSuggest, prepareSimpleSearch } from 'obsidian';
import type { Editor, EditorPosition, EditorSuggestContext, TFile } from 'obsidian';
import { replaceMethod } from '../../core/hooks';
import type { Span } from '../../core/types';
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
/** The start of a block in one line, without the marks of its callout. */
const excerpt = (source: string, { from, to }: Span) =>
  source
    .slice(from, to)
    .replace(/^(?:[ \t]*>)+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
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
        .map(([id, span]) => ({ name: `^${id}`, text: excerpt(source, span) }));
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

interface LinkSuggestions {
  getSourcePath(): string;
  getBlockSuggestions(run: unknown, path: string, query: string): Promise<unknown[]>;
}
/** Obsidian's own list after `[[Note#^` leaves out most blocks inside callouts. */
function suggestQuoted(host: FeatureHost, suggests: readonly object[]): void {
  const links = suggests
    .map((suggest) => (suggest as { suggestManager?: Partial<LinkSuggestions> }).suggestManager)
    .find((manager) => manager?.getBlockSuggestions && manager.getSourcePath) as
    LinkSuggestions | undefined;
  if (!links) return;
  const original = links.getBlockSuggestions;
  host.register(
    replaceMethod(links, 'getBlockSuggestions', async function (run, path, query) {
      const found = await original.call(links, run, path, query);
      try {
        const file = valueFile(host.app, path, links.getSourcePath()),
          source = file && (await host.vault.current(file.path));
        if (!source || !Array.isArray(found)) return found;
        const { blocks, quoted } = (await host.documents.prepare(source)).anchors,
          words = query.toLowerCase().split(' ');
        for (const [id, span] of Object.entries(quoted)) {
          const display = excerpt(source, span),
            text = `${display} ${id}`.toLowerCase();
          if (!blocks[id] && words.every((word) => text.includes(word)))
            found.push({
              type: 'block',
              file,
              path,
              content: source,
              display,
              node: { id },
              score: 0,
              matches: null,
              idMatch: null,
            });
        }
      } catch (error) {
        host.reportAnalysisError(error);
      }
      return found;
    }),
  );
}

export function suggestValues(host: FeatureHost, tables: Tables): void {
  const suggestions = new ValueSuggestions(host, tables);
  host.registerEditorSuggest(suggestions);
  // Obsidian's link suggestions claim everything after `[[`, so these must be asked first.
  const suggests = (
    host.app.workspace as { editorSuggest?: { suggests?: EditorSuggest<unknown>[] } }
  ).editorSuggest?.suggests;
  if (!Array.isArray(suggests)) return;
  const at = suggests.indexOf(suggestions as EditorSuggest<unknown>);
  if (at > 0) suggests.unshift(...suggests.splice(at, 1));
  suggestQuoted(host, suggests);
}
