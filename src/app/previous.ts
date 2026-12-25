import { debounce, type App } from 'obsidian';
import type { createFrontmatterReader } from '../core/frontmatter';
import type { NumberingState } from '../core/types';
import { noteYaml, type VaultDocuments } from '../view/source';

/** Where numbering starts in a note whose Properties say `continues: "[[Previous note]]"`. */
export class PreviousNotes {
  /** What each previous note was last read as, and the numbers it ended with. */
  private known = new Map<
    string,
    { source?: string; start?: string; end?: NumberingState; loop?: string }
  >();
  private tail: Promise<unknown> = Promise.resolve();
  private unresolved = false;
  private stopped = false;
  constructor(
    private app: App,
    private vault: VaultDocuments,
    private readFrontmatter: ReturnType<typeof createFrontmatterReader>,
    private analyze: (
      source: string,
      start?: NumberingState,
    ) => Promise<NumberingState | undefined>,
    private renumbered: (matches: (source: string) => boolean) => void,
    private report: (message: string) => void,
  ) {}
  /** The numbers known now. If there are none yet, the note is drawn again once they are. */
  start(yaml: string): NumberingState | undefined {
    const path = this.previous(yaml);
    if (path === undefined) return;
    const found = this.known.get(path);
    if (!found) {
      this.known.set(path, {});
      void this.run(() => this.follow(path));
    }
    return found?.end;
  }
  async prepare(source: string): Promise<NumberingState | undefined> {
    const path = this.previous(noteYaml(source));
    if (path === undefined) return;
    await this.run(() => this.follow(path));
    return this.known.get(path)?.end;
  }
  /** Why a note that names a previous note starts at 1. */
  async problem(source: string): Promise<string | undefined> {
    await this.prepare(source);
    const yaml = noteYaml(source),
      value = this.property(yaml);
    if (value === undefined) return;
    const path = this.previous(yaml);
    if (path === undefined) return `Continued numbering: no note for ${JSON.stringify(value)}`;
    const loop = this.known.get(path)?.loop;
    if (loop) return `Continued numbering: these notes continue each other: ${loop}`;
  }
  changed(path: string) {
    if (this.known.has(path)) this.update();
  }
  /** A note was created, renamed or deleted, so a link may now lead elsewhere. */
  moved(...paths: string[]) {
    if (this.unresolved || paths.some((path) => this.known.has(path))) this.reset();
  }
  dispose() {
    this.stopped = true;
    this.update.cancel();
    this.reset.cancel();
    this.known.clear();
  }
  private update = debounce(
    () =>
      void this.run(async () => {
        const done = new Set<string>();
        for (const path of [...this.known.keys()]) await this.follow(path, done);
      }),
    300,
    true,
  );
  private reset = debounce(
    () => {
      this.known.clear();
      this.unresolved = false;
      this.renumbered((source) => this.property(noteYaml(source)) !== undefined);
    },
    300,
    true,
  );
  private property(yaml: string): unknown {
    if (!yaml.includes('continues')) return;
    return [this.readFrontmatter(yaml)?.continues].flat()[0] || undefined;
  }
  private previous(yaml: string): string | undefined {
    const value = this.property(yaml);
    if (value === undefined) return;
    const link = /^\s*\[\[([^\]|#]+)/.exec(String(value))?.[1].trim();
    const name = link?.replace(/^(?:\.\.?\/)+/, '');
    // The parser does not know the note's folder, so `../Name` must fit only one note.
    const matches =
      name === link
        ? [this.app.metadataCache.getFirstLinkpathDest(link ?? '', '')]
        : this.app.vault
            .getMarkdownFiles()
            .filter(({ path }) => `/${path}`.endsWith(`/${name!.replace(/\.md$/, '')}.md`));
    if (matches.length === 1 && matches[0]?.extension === 'md') return matches[0].path;
    this.unresolved = true;
  }
  /** One at a time, so that older numbers never replace newer ones. */
  private run(work: () => Promise<void>): Promise<void> {
    const task = this.tail.then(async () => {
      if (this.stopped) return;
      const before = [...this.known].map(([path, { end }]) => [path, JSON.stringify(end)] as const);
      try {
        await work();
      } catch (error) {
        this.report(`Continued numbering: ${String(error)}`);
      }
      if (this.stopped) return;
      const changed = new Set(
        before.flatMap(([path, end]) =>
          JSON.stringify(this.known.get(path)?.end) === end ? [] : [path],
        ),
      );
      if (changed.size)
        this.renumbered((source) => {
          const path = this.previous(noteYaml(source));
          return path !== undefined && changed.has(path);
        });
    });
    this.tail = task;
    return task;
  }
  /** Go back to the first note, then number forward. Notes that did not change are not read again. */
  private async follow(last: string, done = new Set<string>()): Promise<void> {
    const chain: { path: string; source: string }[] = [];
    let path: string | undefined = last;
    while (path !== undefined && !done.has(path)) {
      if (chain.some((note) => note.path === path)) {
        const loop = chain.map((note) => note.path).join(', ');
        for (const note of chain) {
          this.known.set(note.path, { loop });
          done.add(note.path);
        }
        return;
      }
      const source = await this.vault.current(path);
      if (source === undefined) break;
      chain.push({ path, source });
      path = this.previous(noteYaml(source));
    }
    let end = path === undefined ? undefined : this.known.get(path)?.end;
    for (const { path, source } of chain.reverse()) {
      const start = JSON.stringify(end),
        found = this.known.get(path);
      if (found?.source === source && found.start === start) end = found.end;
      else {
        end = await this.analyze(source, end);
        this.known.set(path, { source, start, end });
      }
      done.add(path);
    }
  }
}
