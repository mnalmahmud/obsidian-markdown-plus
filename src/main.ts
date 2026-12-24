import { ViewNavigation } from './rendering/navigation';
import { revisionEdits } from './features/revisions/editing';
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
import { NumberingRegistry } from './core/registry';
import { createFrontmatterReader } from './core/frontmatter';
import { DocumentService } from './document/service';
import { RenderedDocuments } from './rendering/controller';
import { createEditorExtension, refreshExtendedMarkdown } from './rendering/editor';
import { SourceUpdates } from './rendering/sources';
import { navigateNativeLink, navigateSource, observeViewNavigation } from './obsidian/navigation';
import { resolveAnchor } from './rendering/anchors';
import { installNativeParser } from './rendering/native';
import { editorAnalysis } from './rendering/analysis';
import { VaultDocuments } from './obsidian/source';
import { Diagnostics } from './ui/diagnostics';
import { ExtensionSettings } from './settings';
import { readSettings, storedSettings } from './preferences';
import { createMarkupExtension } from './rendering/markup';
import { equationEditor } from './features/references/equations';
import { nativeTableCells } from './features/tables/cells';
import { ImageRenderChild, imageEditorExtension } from './features/images/integration';
import { FootnotePreviews, footnoteHoverSource } from './features/footnotes/previews';
import { registerFootnoteActions } from './features/footnotes/actions';
import { installFootnoteExtraction } from './obsidian/note-composer';
import { registerRename } from './obsidian/rename';
import { crossReferenceAt, renameCrossReference } from './features/references/rename-text';
import { createBlockExtension } from './rendering/blocks';
import type { DocumentModel, BlockPlan } from './core/types';
import { renderBlock } from './rendering/block-renderer';
import { MarkdownSuggestions } from './rendering/suggestions';
import { citationEditor } from './features/citations/editor';
import { presentCitations } from './features/citations/reading';
import { CitationResourcesStore } from './features/citations/resources';
import { codeLineExtension } from './features/code/integration';
import { listEditing } from './features/lists/editing';
import { installNestedProperties } from './obsidian/properties';
import { installOutlineNumbers } from './obsidian/outline';

/** Composition root: host services, shared document analysis, then view adapters. */
export default class ExtendedMarkdown extends Plugin {
  settings = readSettings(undefined);
  readonly registry = new NumberingRegistry();
  private readonly navigation = new ViewNavigation();
  private readonly readFrontmatter = createFrontmatterReader(parseYaml);
  private readonly citations = new CitationResourcesStore(
    this.app,
    this.readFrontmatter,
    () => this.settings,
    (key) => {
      if (!this.running) return;
      const matches = (source: string) => this.citations.uses(source, key);
      this.documents.invalidate(matches);
      this.refreshNative(matches);
      this.refreshEditors(matches);
      this.report(this.reading.refresh(undefined, false, matches));
    },
    (message) => this.registry.diagnostics.add(message),
  );
  private native?: ReturnType<typeof installNativeParser>;
  readonly documents = new DocumentService(this.registry, {
    analyze: (source) => {
      if (!this.native?.active) throw Error('Native Markdown analysis is unavailable');
      return this.native.analyze(source);
    },
    configuration: () => ({ native: this.native?.options, features: this.settings.features }),
    environment: (source) => this.citations.revision(source),
    prepare: (source) => {
      if (!this.native?.active) return Promise.reject(Error('Native analysis is unavailable'));
      return this.native.analyzeAsync(source);
    },
    render: (source, tree) => {
      if (!this.native?.active) throw Error('Native block compilation is unavailable');
      return this.native.render(source, tree);
    },
  });
  private readonly vault = new VaultDocuments(this.app);
  private readonly editors = new Set<EditorView>();
  private running = false;
  private properties?: ReturnType<typeof installNestedProperties>;
  private outline?: ReturnType<typeof installOutlineNumbers>;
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
    localize: () => this.settings.features.localization,
    documents: this.documents,
    matchesPreview: (path, element, source) => this.vault.matchesPreview(path, element, source),
    readSnapshot: (path) => this.vault.snapshot(path),
    resolveSection: resolveAnchor,
    renderMarkdown: (source, root, path, component) =>
      this.renderMarkdown(source, root, path, component),
  });
  private readonly previews = new FootnotePreviews(
    this.app,
    this.documents,
    this.reading,
    () => this.settings.features.footnotes,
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
  private report(task: Promise<unknown>): void {
    void task.catch((error) => this.registry.diagnostics.add(`Rendering: ${String(error)}`));
  }
  private changed(path: string): void {
    if (this.available) {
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
        editor.dispatch({ effects: refreshExtendedMarkdown.of(null) });
  }
  refresh(): void {
    this.refreshEditors();
    this.report(this.reading.refresh());
  }
  private refreshNative(matches?: (source: string) => boolean): void {
    for (const view of this.vault.views(undefined, 'preview'))
      if (!matches || matches(view.getViewData())) view.previewMode.rerender(true);
  }
  async onload(): Promise<void> {
    this.settings = readSettings(await this.loadData());
    this.addSettingTab(new ExtensionSettings(this.app, this));
    this.running = true;
    try {
      this.properties = installNestedProperties(
        this.app,
        this.vault,
        () => this.settings.features.properties,
        (message) => this.registry.diagnostics.add(message),
      );
      this.register(() => this.properties?.dispose());
    } catch (error) {
      this.registry.diagnostics.add(`Nested Properties unavailable: ${String(error)}`);
    }
    this.registerEditorExtension(imageEditorExtension(() => this.settings.features.images));
    this.registerMarkdownPostProcessor((root, context) => {
      context.addChild(new ImageRenderChild(root, () => this.settings.features.images));
    });
    try {
      this.native = installNativeParser(
        MarkdownPreviewRenderer,
        (message) => this.registry.diagnostics.add(message),
        () => this.settings.features,
        this.readFrontmatter,
        {
          environment: (tree) => this.citations.environment(tree),
          prepare: async (source) => {
            const env = await this.citations.prepare(source);
            return env
              ? {
                  noteStyle: env.noteStyle,
                  terms: env.terms,
                  identifiers: env.identifiers,
                  includeUncited: env.includeUncited,
                }
              : undefined;
          },
        },
      );
    } catch (error) {
      this.native?.dispose();
      this.native = undefined;
      this.registry.diagnostics.add(`Markdown extensions unavailable: ${String(error)}`);
    }
    if (this.available) {
      const analyze = (source: string) => {
        try {
          return this.analyze(source);
        } catch (error) {
          this.reportAnalysisError(error);
        }
      };
      const footnotesEnabled = () =>
        this.running && this.available && this.settings.features.footnotes;
      registerFootnoteActions(this, analyze, footnotesEnabled);
      installFootnoteExtraction(this, analyze, footnotesEnabled);
      registerRename(
        this,
        analyze,
        () => this.running && this.available && this.settings.features.crossReferences,
        {
          id: 'rename-cross-reference',
          title: 'Rename cross-reference',
          label: 'Cross-reference ID',
          signal: ':',
          at: crossReferenceAt,
          rename: renameCrossReference,
        },
      );
      this.outline = installOutlineNumbers(
        this.app,
        (source) => this.documents.prepare(source),
        this.registry,
        () =>
          this.running &&
          this.available &&
          (this.settings.features.navigation || this.settings.features.crossReferences),
        () => this.settings.features.localization,
      );
      this.register(() => this.outline?.dispose());
      this.registerHoverLinkSource(footnoteHoverSource, {
        display: this.manifest.name,
        defaultMod: false,
      });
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
      this.registerEditorSuggest(
        new MarkdownSuggestions(
          this.app,
          this.documents,
          this.citations,
          () => this.settings.features,
        ),
      );
      this.registerEditorExtension([
        createEditorExtension(this),
        createMarkupExtension(this, (message) => this.registry.diagnostics.add(message)),
        createBlockExtension(this),
        equationEditor(this),
        nativeTableCells(this),
        listEditing(
          this,
          () =>
            (this.app.vault as { getConfig?(key: string): unknown }).getConfig?.(
              'smartIndentList',
            ) === true,
        ),
        citationEditor(this),
        codeLineExtension(this),
      ]);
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
      const matches = (source: string) => keys.some((key) => this.citations.uses(source, key));
      this.documents.invalidate(matches);
      this.refreshNative(matches);
      this.refreshEditors(matches);
      this.report(this.reading.refresh(undefined, false, matches));
    };
    this.registerEvent(this.app.vault.on('modify', (file) => citationFileChanged(file.path)));
    this.registerEvent(this.app.vault.on('create', (file) => citationFileChanged(file.path)));
    this.registerEvent(this.app.vault.on('delete', (file) => citationFileChanged(file.path)));
    this.registerEvent(
      this.app.vault.on('rename', (file, old) => {
        citationFileChanged(old);
        citationFileChanged(file.path);
      }),
    );
    this.registerEvent(this.app.workspace.on('css-change', () => this.refresh()));
    for (const action of ['accept', 'reject'] as const)
      for (const all of [false, true])
        this.addCommand({
          id: `${action}-${all ? 'all-revisions' : 'revision'}`,
          name: `${action === 'accept' ? 'Accept' : 'Reject'} ${all ? 'all revisions in note' : 'revision at cursor or in selection'}`,
          editorCheckCallback: (checking, editor) => {
            if (!this.available) return false;
            const source = editor.getValue();
            const edits = revisionEdits(
              source,
              this.analyze(source).markup,
              action,
              all ? 0 : editor.posToOffset(editor.getCursor('from')),
              all ? source.length : editor.posToOffset(editor.getCursor('to')),
            );
            if (!edits.length) return false;
            if (!checking)
              editor.transaction({
                changes: edits.map((edit) => ({
                  from: editor.offsetToPos(edit.from),
                  to: editor.offsetToPos(edit.to),
                  text: edit.insert,
                })),
              });
            return true;
          },
        });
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
  async applySettings(): Promise<void> {
    await this.saveData(storedSettings(this.settings));
    this.properties?.refresh();
    this.citations.invalidate();
    this.previews.clear();
    this.native?.refresh();
    this.documents.clear();
    this.outline?.refresh();
    this.refreshNative();
    this.refresh();
  }
  onunload(): void {
    this.running = false;
    this.navigation.dispose();
    this.citations.dispose();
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
