import { ViewNavigation } from '../view/navigation';
import {
  Plugin,
  MarkdownRenderer,
  MarkdownPreviewRenderer,
  debounce,
  parseYaml,
  type Component,
  type TFile,
} from 'obsidian';
import { EditorView } from '@codemirror/view';
import { NumberingRegistry } from '../core/registry';
import { createFrontmatterReader } from '../core/frontmatter';
import { DocumentService } from '../document/service';
import { RenderedDocuments } from './controller';
import { createEditorExtension, refreshMarkdownPlus } from './editor';
import { SourceUpdates } from './sources';
import { navigateNativeLink, navigateSource, observeViewNavigation } from '../view/host-navigation';
import { openBlocks, previewLinks, resolveAnchor } from '../view/anchors';
import { installNativeParser } from './parser';
import { PreviousNotes } from './previous';
import { editorAnalysis } from '../view/analysis';
import { noteYaml, VaultDocuments } from '../view/source';
import { Diagnostics } from './diagnostics';
import { ExtensionSettings } from './settings';
import { readSettings } from './preferences';
import { createMarkupExtension } from './markup';
import { FootnotePreviews } from '../features/footnotes/previews';
import { createBlockExtension } from './blocks';
import type { DocumentModel, BlockPlan } from '../core/types';
import { renderBlock } from './block-renderer';
import { defineMacros } from '../view/macros';
import { viewFeatures } from '../features/views';
import { numbersChanged, type FeatureHost, type ViewFeature } from '../view/feature';
import { presentCitations } from '../features/citations/reading';
import type { CitationEnvironment } from '../document/citations';
import { CitationResourcesStore } from '../features/citations/resources';

/** Composition root: host services, shared document analysis, then view adapters. */
export default class MarkdownPlus extends Plugin implements FeatureHost {
  settings = readSettings(undefined);
  readonly registry = new NumberingRegistry();
  private readonly navigation = new ViewNavigation();
  private readonly readFrontmatter = createFrontmatterReader(parseYaml);
  readonly citations = new CitationResourcesStore(
    this.app,
    this.readFrontmatter,
    () => this.settings,
    (key) => {
      if (this.running) this.redraw((source) => this.citations.uses(source, key));
    },
    (message) => this.registry.diagnostics.add(message),
  );
  private native?: ReturnType<typeof installNativeParser>;
  readonly documents = new DocumentService(this.registry, {
    analyze: (source) => {
      if (!this.native?.active) throw Error('Native Markdown analysis is unavailable');
      return this.native.analyze(source);
    },
    configuration: () => ({
      native: this.native?.options,
      smartPunctuation: this.settings.smartPunctuation,
    }),
    environment: (source) => [
      this.citations.revision(source),
      this.previous.start(noteYaml(source)),
    ],
    prepare: (source) => {
      if (!this.native?.active) return Promise.reject(Error('Native analysis is unavailable'));
      return this.native.analyzeAsync(source);
    },
    render: (source, tree) => {
      if (!this.native?.active) throw Error('Native block compilation is unavailable');
      return this.native.render(source, tree);
    },
  });
  readonly vault = new VaultDocuments(this.app);
  readonly previous = new PreviousNotes(
    this.app,
    this.vault,
    this.readFrontmatter,
    async (source, previous) => {
      const resources = { citations: await this.citationEnvironment(source), previous };
      return (await this.native?.analyzeAsync(source, resources))?.document.numberingEnd;
    },
    (matches) => {
      this.redraw(matches);
      this.app.workspace.trigger(numbersChanged);
    },
    (message) => this.registry.diagnostics.add(message),
  );
  private readonly editors = new Set<EditorView>();
  private running = false;
  private readonly reading = new RenderedDocuments({
    viewNavigation: this.navigation,
    prepare: async (source) => {
      const resources = await this.citations.prepare(source);
      await this.documents.prepare(source);
      return resources ? { includeUncited: !!resources.includeUncited } : undefined;
    },
    registry: this.registry,
    navigate: (root, document, path, offset) =>
      navigateSource(this.app, root, path, document, offset, (message) =>
        this.registry.diagnostics.add(message),
      ),
    nativeLink: (root, document, path, offset, event) =>
      navigateNativeLink(this.app, root, document, path, offset, event, (message) =>
        this.registry.diagnostics.add(message),
      ),
    citations: (root, binding, documentId, navigate) =>
      presentCitations(
        root,
        binding,
        this.citations.format(binding.document),
        documentId,
        navigate,
      ),
    documents: this.documents,
    matchesPreview: (path, element, source) => this.vault.matchesPreview(path, element, source),
    readSnapshot: (path) => this.vault.snapshot(path),
    previewLink: previewLinks(this),
    resolveSection: resolveAnchor,
    renderMarkdown: (source, root, path, component) =>
      this.renderMarkdown(source, root, path, component),
  });
  private readonly previews = new FootnotePreviews(
    this.app,
    this.documents,
    this.reading,
    (message) => this.registry.diagnostics.add(message),
  );
  private readonly updates = new SourceUpdates(
    async (path) => {
      if (!this.reading.uses(path) && !this.vault.views(path, 'preview').length) return;
      return this.vault.current(path);
    },
    async (path, source) => {
      for (const view of this.vault.views(path, 'preview')) {
        if (view.previewMode.get() !== source) view.previewMode.set(source, false);
      }
      await this.reading.refresh(path, true);
    },
  );
  private readonly flush = debounce(() => this.report(this.updates.flush()), 100, true);
  get ready(): boolean {
    return this.running && this.available;
  }
  get available(): boolean {
    return this.native?.active ?? false;
  }
  analyzeAsync(source: string) {
    return this.documents.prepare(source);
  }
  reportAnalysisError(error: unknown) {
    if (this.running) this.registry.diagnostics.add(`Editor analysis: ${String(error)}`);
  }
  retainAnalysis(document: DocumentModel) {
    return this.documents.retain(document);
  }
  analyze(source: string) {
    return this.documents.analyze(source);
  }
  readonly tryAnalyze = (source: string) => {
    try {
      return this.analyze(source);
    } catch (error) {
      this.reportAnalysisError(error);
    }
  };
  private report(task: Promise<unknown>): void {
    void task.catch((error) => this.registry.diagnostics.add(`Rendering: ${String(error)}`));
  }
  /** Parse and show these notes again, because another file that they use changed. */
  private redraw(matches: (source: string) => boolean): void {
    this.documents.invalidate(matches);
    this.refreshNative(matches);
    this.refreshEditors(matches);
    this.report(this.reading.refresh(undefined, false, matches));
  }
  private async citationEnvironment(source: string): Promise<CitationEnvironment | undefined> {
    const env = await this.citations.prepare(source);
    return (
      env && {
        noteStyle: env.noteStyle,
        terms: env.terms,
        identifiers: env.identifiers,
        includeUncited: env.includeUncited,
      }
    );
  }
  private changed(path: string): void {
    if (this.available) {
      this.previous.changed(path);
      this.updates.changed(path);
      this.flush();
    }
  }
  async readSource(file: TFile): Promise<string> {
    const source = await this.vault.current(file.path);
    if (source === undefined) throw Error('Source note no longer exists');
    return source;
  }
  private renderMarkdown(source: string, root: HTMLElement, path: string, component: Component) {
    return MarkdownRenderer.render(this.app, source, root, path, component);
  }
  editorViewChanged(view: EditorView, added: boolean): void {
    if (added) this.editors.add(view);
    else this.editors.delete(view);
  }
  private refreshEditors(matches?: (source: string) => boolean): void {
    for (const editor of this.editors)
      if (!matches || matches(editor.state.doc.toString()))
        editor.dispatch({ effects: refreshMarkdownPlus.of(null) });
  }
  refresh(): void {
    this.refreshEditors();
    this.report(this.reading.refresh());
  }
  private refreshNative(matches?: (source: string) => boolean): void {
    for (const view of this.vault.views(undefined, 'preview'))
      if (!matches || matches(view.getViewData())) view.previewMode.rerender(true);
  }
  private loadFeatures(features: readonly ViewFeature[]): void {
    for (const feature of features) {
      feature.load?.(this);
      if (feature.editor) this.registerEditorExtension(feature.editor(this));
    }
  }
  async onload(): Promise<void> {
    this.settings = readSettings(await this.loadData());
    void this.defineMacros();
    this.addSettingTab(new ExtensionSettings(this.app, this));
    this.running = true;
    this.loadFeatures(viewFeatures.filter((feature) => feature.standalone));
    try {
      this.native = installNativeParser(
        MarkdownPreviewRenderer,
        (message) => this.registry.diagnostics.add(message),
        () => ({ smartPunctuation: this.settings.smartPunctuation }),
        this.readFrontmatter,
        {
          current: (tree) => ({
            citations: this.citations.environment(tree),
            previous: this.previous.start(
              tree.children?.find((node) => node.type === 'yaml')?.value ?? '',
            ),
          }),
          prepare: async (source) => ({
            citations: await this.citationEnvironment(source),
            previous: await this.previous.prepare(source),
          }),
        },
      );
    } catch (error) {
      this.native?.dispose();
      this.native = undefined;
      this.registry.diagnostics.add(`Markdown extensions unavailable: ${String(error)}`);
    }
    if (this.available) {
      this.register(openBlocks(this.app, (source) => this.documents.prepare(source)));
      try {
        this.register(
          observeViewNavigation(
            (owner, request) => this.navigation.notify(owner, request),
            (error) => {
              this.registry.diagnostics.add(`Container navigation unavailable: ${String(error)}`);
              this.navigation.dispose();
              this.refresh();
            },
          ),
        );
        this.navigation.available = true;
      } catch (error) {
        this.registry.diagnostics.add(`Container navigation unavailable: ${String(error)}`);
      }
      this.registerEditorExtension([
        createEditorExtension(this),
        createMarkupExtension(this, (message) => this.registry.diagnostics.add(message)),
        createBlockExtension(this),
      ]);
      this.loadFeatures(viewFeatures.filter((feature) => !feature.standalone));
      this.registerMarkdownPostProcessor(
        (root, context) => this.reading.render(root, context),
        100,
      );
    }
    this.register(() => this.flush.cancel());
    this.registerEvent(
      this.app.workspace.on('editor-change', (_editor, info) => {
        if (info.file) this.changed(info.file.path);
      }),
    );
    this.registerEvent(this.app.metadataCache.on('changed', (file) => this.changed(file.path)));
    const citationFileChanged = (path: string) => {
      const keys = this.citations.invalidate(path);
      if (!keys.length) return;
      this.redraw((source) => keys.some((key) => this.citations.uses(source, key)));
    };
    this.registerEvent(this.app.vault.on('modify', (file) => citationFileChanged(file.path)));
    for (const event of ['create', 'delete'] as const)
      this.registerEvent(
        this.app.vault.on(event as 'create', (file) => {
          citationFileChanged(file.path);
          this.previous.moved(file.path);
        }),
      );
    this.registerEvent(
      this.app.vault.on('rename', (file, old) => {
        citationFileChanged(old);
        citationFileChanged(file.path);
        this.previous.moved(old, file.path);
      }),
    );
    this.registerEvent(this.app.workspace.on('css-change', () => this.refresh()));
    this.addCommand({
      id: 'show-diagnostics',
      name: 'Show Markdown diagnostics',
      callback: () => new Diagnostics(this.app, this).open(),
    });
    this.app.workspace.onLayoutReady(() => {
      if (!this.running || !this.available) return;
      this.refreshNative();
      this.refresh();
    });
  }
  formatCitations(document: DocumentModel) {
    return this.citations.format(document);
  }
  hoverFootnote(view: EditorView, target: HTMLElement, offset: number, event: MouseEvent): void {
    this.report(
      this.previews.show(view, target, offset, event, editorAnalysis(this).current(view.state)),
    );
  }
  renderFootnote(...args: Parameters<FootnotePreviews['render']>): Promise<boolean> {
    return this.previews.render(...args);
  }
  reportBlockError(error: unknown): void {
    this.registry.diagnostics.add(`Block preview: ${String(error)}`);
  }
  renderBlock(
    view: EditorView,
    element: HTMLElement,
    markup: BlockPlan,
    document: DocumentModel,
    component: Component,
    events?: HTMLElement,
  ): Promise<void> {
    return renderBlock(
      {
        documents: this.documents,
        editorDocument: (view) =>
          editorAnalysis(this).current(view.state) ?? this.analyze(view.state.doc.toString()),
        reading: this.reading,
        active: () => this.running,
        hoverFootnote: (view, target, offset, event) =>
          this.hoverFootnote(view, target, offset, event),
      },
      view,
      element,
      markup,
      document,
      component,
      events,
    );
  }
  /** Equations are drawn after this, as Obsidian waits for the same library. */
  private defineMacros(): Promise<void> {
    return defineMacros(this.settings.macros).catch((error) => {
      this.registry.diagnostics.add(`Math macros: ${String(error)}`);
    });
  }
  async applySettings(): Promise<void> {
    await this.saveData(this.settings);
    await this.defineMacros();
    this.citations.invalidate();
    this.previews.clear();
    this.native?.refresh();
    this.documents.clear();
    this.refreshNative();
    this.refresh();
  }
  onunload(): void {
    this.running = false;
    this.navigation.dispose();
    this.citations.dispose();
    this.previous.dispose();
    this.previews.dispose();
    const native = this.available;
    this.native?.dispose();
    this.updates.dispose();
    const projected = this.reading.dispose();
    this.editors.clear();
    this.documents.clear();
    if (native || projected) queueMicrotask(() => this.refreshNative());
  }
}
