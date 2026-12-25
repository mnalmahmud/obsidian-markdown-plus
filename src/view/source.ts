import { getFrontMatterInfo, MarkdownView, TFile, type App } from 'obsidian';

/** The text of a note's Properties. */
export const noteYaml = (source: string) =>
  getFrontMatterInfo(source.replace(/^\uFEFF/, ''))
    .frontmatter.replace(/\r\n/g, '\n')
    .replace(/\n$/, '');

/** The only service that chooses between live editor content and saved vault content. */
export class VaultDocuments {
  constructor(private app: App) {}
  views(path?: string, mode?: 'source' | 'preview'): MarkdownView[] {
    return this.app.workspace
      .getLeavesOfType('markdown')
      .map((leaf) => leaf.view)
      .filter(
        (view): view is MarkdownView =>
          view instanceof MarkdownView &&
          (!path || view.file?.path === path) &&
          (!mode || view.getMode() === mode),
      );
  }
  view(path: string) {
    const active = this.app.workspace.activeEditor;
    if (
      active instanceof MarkdownView &&
      active.file?.path === path &&
      active.getMode() === 'source'
    )
      return active;
    return this.views(path, 'source')[0];
  }
  current(path: string): string | Promise<string> | undefined {
    const editor = this.view(path)?.editor;
    if (editor) return editor.getValue();
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? this.app.vault.cachedRead(file) : undefined;
  }
  matchesPreview(path: string, element: HTMLElement, source: string): boolean {
    const preview = this.views(path, 'preview').find((view) =>
      view.previewMode.containerEl.contains(element),
    );
    if (!preview || preview.previewMode.get() !== source) return false;
    const editor = this.view(path)?.editor;
    return !editor || editor.getValue() === source;
  }
  async snapshot(path: string): Promise<{ source: string; dirty: boolean } | undefined> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    const saved = await this.app.vault.cachedRead(file),
      source = this.view(path)?.editor.getValue() ?? saved;
    return { source, dirty: source !== saved };
  }
}
