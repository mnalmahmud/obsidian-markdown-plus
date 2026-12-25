import { Component, MarkdownRenderer } from 'obsidian';
import type { FeatureHost } from '../../view/feature';
import { tableGrid, type Grid } from './table';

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
    // Obsidian finds only a part of multiline tables and tables with a caption.
    const { blocks } = (await this.host.documents.prepare(source)).anchors,
      id = Object.keys(blocks).find((key) => key.toLowerCase() === block.toLowerCase());
    if (id === undefined) return;
    const table = source.slice(blocks[id].from, blocks[id].to),
      key = `${path}\n${table}`;
    let grid = this.rendered.get(key);
    if (!grid) this.rendered.set(key, (grid = this.render(path, table)));
    return grid;
  }
  private async render(path: string, table: string) {
    const root = createDiv();
    await MarkdownRenderer.render(
      this.host.app,
      // shortcut: a value inside the table shows as a link, because tables could show each other
      // without end. Follow the chain if somebody needs it.
      table.replace(/!(?=\[\[[^[\]|#\n]*#\^[\w-]+:)/g, ' '),
      root,
      path,
      this.scope,
    );
    const element = root.querySelector('table');
    return element ? tableGrid(element) : undefined;
  }
}
