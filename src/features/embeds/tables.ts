import { Component, MarkdownRenderer, type TFile } from 'obsidian';
import type { FeatureHost } from '../../view/feature';
import { tableGrid, type Grid } from './table';
import { valueFile } from './values';

/** A value of a table. */
const cellEmbed = /!\[\[([^[\]|#\n]*)#\^([\w-]+):/g;

/** Renders the tables that values come from. One table can serve many values. */
export class Tables extends Component {
  private readonly rendered = new Map<string, Promise<Grid | undefined>>();
  private scope = this.addChild(new Component());
  constructor(private readonly host: FeatureHost) {
    super();
  }
  onload() {
    // A cell can show something from another note.
    this.registerEvent(
      this.host.app.metadataCache.on('changed', () => {
        this.rendered.clear();
        this.removeChild(this.scope);
        this.scope = this.addChild(new Component());
      }),
    );
  }
  async current(path: string, block: string): Promise<Grid | undefined> {
    const source = await this.host.vault.current(path);
    return source === undefined ? undefined : this.read(path, source, block);
  }
  async read(path: string, source: string, block: string): Promise<Grid | undefined> {
    if (!this.host.ready) return;
    const table = await this.table(source, block);
    if (table === undefined) return;
    const key = `${path}#^${block.toLowerCase()}\n${table}`;
    let grid = this.rendered.get(key);
    if (!grid) this.rendered.set(key, (grid = this.render(path, block, table)));
    return grid;
  }
  /** Obsidian finds only a part of multiline tables and tables with a caption. */
  private async table(source: string, block: string) {
    const span = (await this.host.documents.prepare(source)).anchors.blocks[block.toLowerCase()];
    return span && source.slice(span.from, span.to);
  }
  /** Whether a table shows a value of the goal, also through other tables. */
  private async shows(
    file: TFile | null,
    block: string,
    goal: string,
    seen = new Set<string>(),
  ): Promise<boolean> {
    const key = `${file?.path}#^${block.toLowerCase()}`;
    if (key === goal) return true;
    if (!file || seen.has(key)) return false;
    seen.add(key);
    const source = await this.host.vault.current(file.path),
      table = source === undefined ? undefined : await this.table(source, block);
    for (const [, path, inner] of table?.matchAll(cellEmbed) ?? [])
      if (await this.shows(valueFile(this.host.app, path, file.path), inner, goal, seen))
        return true;
    return false;
  }
  private async render(path: string, block: string, table: string) {
    // Tables that show each other would never end, so such a value stays a link.
    for (const match of table.matchAll(cellEmbed)) {
      const file = valueFile(this.host.app, match[1], path);
      if (await this.shows(file, match[2], `${path}#^${block.toLowerCase()}`))
        table = `${table.slice(0, match.index)} ${table.slice(match.index + 1)}`;
    }
    const root = createDiv();
    await MarkdownRenderer.render(this.host.app, table, root, path, this.scope);
    const element = root.querySelector('table');
    return element ? tableGrid(element) : undefined;
  }
}
