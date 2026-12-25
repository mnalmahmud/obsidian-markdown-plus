import type { ChangeSet, Text } from '@codemirror/state';
import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { Notice, editorInfoField, type EmbedCache } from 'obsidian';
import type { FeatureHost } from '../../view/feature';
import { valueLink } from './property';
import { renamedCell } from './table';
import type { Tables } from './tables';
import { valueFile } from './values';

/**
 * Rows or columns were added, removed or moved. While somebody types in a cell, Obsidian also
 * aligns the other rows, but only one line has new text.
 */
export function isRearranged(before: Text, after: Text, changes: ChangeSet): boolean {
  if (before.lines !== after.lines) return true;
  const changed = new Set<number>(),
    text = (doc: Text, line: number) => doc.line(line).text.replace(/\s+/g, '').replace(/-+/g, '-');
  changes.iterChangedRanges((_fromA, _toA, from, to) => {
    for (let line = after.lineAt(from).number; line <= after.lineAt(to).number; line++)
      if (text(before, line) !== text(after, line)) changed.add(line);
  });
  return changed.size > 1;
}

/** Replace each embed at its last known position, or at the nearest equal text. */
function edits(source: string, renames: readonly { embed: EmbedCache; text: string }[]) {
  const taken = new Set<number>();
  return renames.flatMap(({ embed, text }) => {
    const { original } = embed,
      start = embed.position.start.offset;
    let nearest = -1;
    for (let at = source.indexOf(original); at >= 0; at = source.indexOf(original, at + 1))
      if (!taken.has(at) && (nearest < 0 || Math.abs(at - start) < Math.abs(nearest - start)))
        nearest = at;
    if (nearest < 0) return [];
    taken.add(nearest);
    return [{ from: nearest, to: nearest + original.length, text }];
  });
}

/** Give the embeds that show a cell of this note the new name of its row or column. */
async function follow(
  host: FeatureHost,
  tables: Tables,
  path: string,
  before: string,
  after: string,
): Promise<boolean> {
  const { metadataCache, vault } = host.app;
  let settled = true,
    count = 0,
    notes = 0;
  for (const [source, targets] of Object.entries(metadataCache.resolvedLinks)) {
    const file = targets[path] ? vault.getFileByPath(source) : null,
      embeds = file && metadataCache.getFileCache(file)?.embeds;
    const renames: { embed: EmbedCache; text: string }[] = [];
    for (const embed of embeds ?? []) {
      const link = valueLink(embed.link);
      if (!link?.block || valueFile(host.app, link.path, source)?.path !== path) continue;
      const old = await tables.read(path, before, link.block),
        now = await tables.read(path, after, link.block);
      if (!old || !now) continue;
      const name = renamedCell(old, now, link.name);
      if (name === undefined) settled = false;
      else if (name !== link.name)
        renames.push({ embed, text: embed.original.replace(`:${link.name}`, () => `:${name}`) });
    }
    if (!file || !renames.length) continue;
    const editor = host.vault.view(source)?.editor;
    if (editor)
      editor.transaction({
        changes: edits(editor.getValue(), renames).map(({ from, to, text }) => ({
          from: editor.offsetToPos(from),
          to: editor.offsetToPos(to),
          text,
        })),
      });
    else
      await vault.process(file, (data) =>
        edits(data, renames)
          .sort((a, b) => b.from - a.from)
          .reduce((text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to), data),
      );
    if (source !== path) {
      count += renames.length;
      notes++;
    }
  }
  if (count)
    new Notice(
      `Updated ${count} table ${count === 1 ? 'value' : 'values'} in ${notes} ${notes === 1 ? 'note' : 'notes'}.`,
    );
  return settled;
}

/** Obsidian updates links when a note gets a new name. This does it for rows and columns. */
export function followRenames(host: FeatureHost, tables: Tables) {
  let queue = Promise.resolve(true);
  const run = (path: string, before: Text, after: Text) =>
    (queue = queue
      .then(() => follow(host, tables, path, before.toString(), after.toString()))
      .catch((error) => {
        host.reportAnalysisError(error);
        return true;
      }));
  return ViewPlugin.fromClass(
    class {
      /** The note before the first change that the embeds don't follow yet. */
      private before?: Text;
      private path?: string;
      private timer = 0;
      private current: Text;
      constructor(view: EditorView) {
        this.current = view.state.doc;
      }
      update({ docChanged, startState, state, changes }: ViewUpdate) {
        if (!docChanged) return;
        this.current = state.doc;
        if (isRearranged(startState.doc, state.doc, changes)) this.flush(startState.doc);
        else {
          this.path ??= startState.field(editorInfoField, false)?.file?.path;
          this.before ??= startState.doc;
          window.clearTimeout(this.timer);
          this.timer = window.setTimeout(() => void this.settle(), 1500);
        }
      }
      destroy() {
        this.flush(this.current);
      }
      private flush(after: Text) {
        window.clearTimeout(this.timer);
        if (this.before && this.path) void run(this.path, this.before, after);
        this.before = this.path = undefined;
      }
      private async settle() {
        const { before, path } = this,
          after = this.current;
        if (!before || !path) return;
        const settled = await run(path, before, after);
        // An empty cell has no name. Wait for the new one.
        if (settled && this.before === before)
          this.before = this.current === after ? undefined : after;
      }
    },
  );
}
