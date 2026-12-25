import type { ViewNavigation } from '../view/navigation';
import { Component, MarkdownRenderChild, type MarkdownPostProcessorContext } from 'obsidian';
import type { DocumentService } from '../document/service';
import { RenderBinding } from '../document/binding';
import { projectDocument, type Projection } from '../document/projection';
import type { DocumentModel } from '../core/types';
import type { NumberingRegistry } from '../core/registry';
import { presentReading } from './reading';
import { RenderingCapabilities } from './capabilities';

function inNativeTableCell(element: HTMLElement) {
  const table = element.closest('.cm-table-widget');
  const embed = element.closest('.internal-embed');
  return table && (!embed || !table.contains(embed));
}

interface RenderHost {
  viewNavigation?: ViewNavigation;
  prepare?(source: string): Promise<{ includeUncited: boolean } | undefined>;
  citations?(
    root: HTMLElement,
    binding: RenderBinding,
    documentId: string,
    navigate: (offset: number) => boolean,
  ): { restore(): void };
  navigate?(root: HTMLElement, document: DocumentModel, path: string, offset: number): boolean;
  nativeLink?(
    root: HTMLElement,
    document: DocumentModel,
    path: string,
    offset: number,
    event: MouseEvent,
  ): boolean;
  registry: NumberingRegistry;
  documents: DocumentService;
  matchesPreview?(path: string, element: HTMLElement, source: string): boolean;
  readSnapshot(path: string): Promise<{ source: string; dirty: boolean } | undefined>;
  /** The link that a page preview shows. */
  previewLink?(element: HTMLElement, path: string): string | undefined;
  resolveSection(
    document: DocumentModel,
    link: string,
  ): { from: number; to?: number; quote?: number } | undefined;
  renderMarkdown(
    source: string,
    root: HTMLElement,
    path: string,
    component: Component,
  ): Promise<void>;
}
interface PreparedSource {
  snapshot: { source: string; dirty: boolean };
  resources?: { includeUncited: boolean };
}
interface Presentation {
  document: DocumentModel;
  element: HTMLElement;
  projection?: Projection;
  restore(): void;
}
interface ProjectionJob {
  document: DocumentModel;
  revision: number;
  component: Component;
  task: Promise<void>;
}

class RenderRoot extends MarkdownRenderChild {
  task?: Promise<void>;
  revision = 0;
  presentation?: Presentation;
  pending?: ProjectionJob;
  constructor(
    root: HTMLElement,
    public context: MarkdownPostProcessorContext,
    private release: (root: RenderRoot) => void,
  ) {
    super(root);
  }
  begin(): number {
    this.pending?.component.unload();
    this.pending = undefined;
    return ++this.revision;
  }
  restore(): void {
    const old = this.presentation;
    this.presentation = undefined;
    old?.restore();
  }
  onunload(): void {
    this.release(this);
  }
}

/**
 * Whether an element shows all of a note. Obsidian and other plugins also render short texts, such
 * as a query result, in the name of a note. The note must not replace those.
 */
function wholeNote(element: HTMLElement, { source, frontmatter }: DocumentModel): boolean {
  if (element.closest('.internal-embed, .print')) return true;
  const citation = element.querySelector<HTMLElement>('[data-markdown-plus-length]'),
    body = source.slice(frontmatter?.to ?? 0).trim();
  return Number(citation?.dataset.markdownPlusLength ?? -1) >= body.length;
}

/** Native lifetimes own render state; all semantic work comes from DocumentService. */
export class RenderedDocuments {
  private roots = new Map<HTMLElement, RenderRoot>();
  private generated = new WeakMap<HTMLElement, { path: string; docId?: string }>();
  private stopped = false;
  private preparations = new Map<string, Promise<PreparedSource | undefined>>();
  private capabilities: RenderingCapabilities;
  constructor(private host: RenderHost) {
    this.capabilities = new RenderingCapabilities(host.registry);
  }
  private present(
    element: HTMLElement,
    binding: RenderBinding,
    documentId: string,
    path: string,
    options: Parameters<typeof presentReading>[3],
    navigationRoot = element,
  ) {
    const navigate = (offset: number) =>
        this.host.navigate?.(navigationRoot, binding.document, path, offset) ?? false,
      patch = presentReading(element, binding, this.host.registry, {
        ...options,
        documentId,
        sourcePath: path,
        viewNavigation: this.host.viewNavigation,
        navigate,
        nativeLink: (offset, event) =>
          this.host.nativeLink?.(navigationRoot, binding.document, path, offset, event) ?? false,
      }),
      citations = this.host.citations?.(element, binding, documentId, navigate);
    return {
      restore() {
        citations?.restore();
        patch.restore();
      },
    };
  }
  private acquire(element: HTMLElement, context: MarkdownPostProcessorContext): RenderRoot {
    let root = this.roots.get(element);
    if (
      !root ||
      root.context.docId !== context.docId ||
      root.context.sourcePath !== context.sourcePath
    ) {
      const previous = root;
      root = new RenderRoot(element, context, (owner) => this.release(owner));
      root.presentation = previous?.presentation;
      this.roots.set(element, root);
      if (previous) {
        previous.presentation = undefined;
        previous.begin();
        previous.unload();
      }
      context.addChild(root);
    }
    root.context = context;
    return root;
  }
  private current(root: RenderRoot, revision: number): boolean {
    return !this.stopped && this.roots.get(root.containerEl) === root && root.revision === revision;
  }
  async render(
    element: HTMLElement,
    context: MarkdownPostProcessorContext,
    force = false,
  ): Promise<void> {
    if (this.stopped || inNativeTableCell(element)) return;
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      const generated = this.generated.get(node);
      if (generated?.path === context.sourcePath) {
        generated.docId = context.docId;
        return;
      }
    }
    const root = this.acquire(element, context),
      revision = root.begin();
    let task = this.update(root, revision, element, context, force);
    root.task = task;
    for (;;) {
      await task;
      if (root.task === undefined || root.task === task) return;
      task = root.task;
    }
  }
  private prepareSource(
    path: string,
    snapshot: PreparedSource['snapshot'],
  ): Promise<PreparedSource | undefined> {
    const pending = this.preparations.get(path);
    if (pending) return pending;
    const task = (async () => {
      while (snapshot && !this.stopped) {
        const resources = await this.host.prepare!(snapshot.source);
        if (this.stopped) return;
        const latest = await this.host.readSnapshot(path);
        if (!latest) return;
        if (latest.source === snapshot.source) return { snapshot: latest, resources };
        snapshot = latest;
      }
    })().finally(() => {
      if (this.preparations.get(path) === task) this.preparations.delete(path);
    });
    this.preparations.set(path, task);
    return task;
  }
  private async update(
    root: RenderRoot,
    revision: number,
    element: HTMLElement,
    context: MarkdownPostProcessorContext,
    force: boolean,
  ): Promise<void> {
    const path = context.sourcePath;
    let snapshot: PreparedSource['snapshot'] | undefined;
    let resources: PreparedSource['resources'];
    try {
      const source =
        !force &&
        !element.closest('.internal-embed,.print') &&
        context.getSectionInfo(element)?.text;
      if (typeof source === 'string' && this.host.matchesPreview?.(path, element, source)) {
        resources = await this.host.prepare?.(source);
        if (!this.current(root, revision)) return;
        if (
          context.getSectionInfo(element)?.text === source &&
          this.host.matchesPreview(path, element, source)
        )
          snapshot = { source, dirty: false };
      }
      if (!snapshot) {
        snapshot = await this.host.readSnapshot(path);
        if (!this.current(root, revision)) return;
        if (snapshot && this.host.prepare) {
          const prepared = await this.prepareSource(path, snapshot);
          snapshot = prepared?.snapshot;
          resources = prepared?.resources;
        }
      }
    } catch (error) {
      if (!this.current(root, revision)) return;
      throw error;
    }
    if (!this.current(root, revision)) return;
    if (!snapshot || inNativeTableCell(element)) {
      this.release(root);
      return;
    }
    const document = this.host.documents.analyze(snapshot.source),
      lateCitations =
        !!resources &&
        (document.citations.length > 0 || resources.includeUncited) &&
        !context.getSectionInfo(element) &&
        wholeNote(element, document) &&
        (!!root.presentation?.projection ||
          (!element.hasAttribute('data-markdown-plus-bibliography') &&
            !element.querySelector('[data-markdown-plus-bibliography]')));
    const scope =
      element.closest<HTMLElement>('.markdown-preview-view') ??
      (lateCitations ? element : undefined);
    const embed = scope?.closest('.internal-embed');
    const link = embed
      ? (embed.getAttribute('src') ?? '')
      : scope && this.host.previewLink?.(scope, path);
    const range = link === undefined ? undefined : this.host.resolveSection(document, link);
    const subsection =
      range &&
      (range.from !== 0 || (range.to ?? document.source.length) !== document.source.length);
    const projection =
      (range &&
        projectDocument(
          document,
          range.from,
          range.to ?? document.source.length,
          force || snapshot.dirty || !!subsection || lateCitations,
          range.quote,
        )) ||
      (lateCitations ? projectDocument(document, 0, document.source.length, true) : undefined);
    let binding = new RenderBinding(document);
    if (projection && scope) {
      const local = this.host.documents.analyze(projection.source);
      binding = new RenderBinding(document, local, projection, projection.range);
      const nativeMatches =
        !lateCitations &&
        !this.roots.get(scope)?.presentation?.projection &&
        [scope, ...scope.querySelectorAll<HTMLElement>('[data-markdown-plus-document]')].some(
          (node) =>
            node.closest('.internal-embed') === embed &&
            node.dataset.markdownPlusDocument === local.key,
        );
      if (!nativeMatches) {
        const owner = scope === element ? root : this.acquire(scope, context);
        if (
          owner.presentation?.projection &&
          owner.presentation.document === document &&
          owner.presentation.element.parentElement === scope
        )
          return;
        if (owner !== root && owner.pending?.document === document) {
          await owner.pending.task;
          return;
        }
        const token = owner === root ? revision : owner.begin();
        await this.project(owner, token, document, projection, binding);
        return;
      }
    }
    if (!this.current(root, revision)) return;
    const sectionFor = (node: HTMLElement) => {
      const info = context.getSectionInfo(node);
      if (!info || !projection || info.text === document.source) return info;
      return {
        ...info,
        lineStart: info.lineStart + projection.section.lineStart,
        lineEnd: info.lineEnd + projection.section.lineStart,
      };
    };
    root.restore();
    const patch = this.present(element, binding, context.docId, context.sourcePath, {
      section: sectionFor(element),
      sectionFor,
    });
    root.presentation = { document, element, restore: () => patch.restore() };
    this.report(binding);
    await this.capabilities.inspect(element);
  }
  async renderContent(
    element: HTMLElement,
    source: string,
    binding: RenderBinding,
    path: string,
    component: Component,
    navigationRoot = element,
  ): Promise<void> {
    const generated: { path: string; docId?: string } = { path };
    this.generated.set(element, generated);
    let cancelled = false;
    component.register(() => {
      cancelled = true;
    });
    await this.host.renderMarkdown(source, element, path, component);
    if (cancelled || this.stopped) return;
    const patch = this.present(
      element,
      binding,
      generated.docId ?? binding.document.key,
      path,
      {
        section: binding.projection?.section,
        sourceOccurrences: !binding.projection,
      },
      navigationRoot,
    );
    component.register(() => patch.restore());
  }
  private async project(
    root: RenderRoot,
    revision: number,
    document: DocumentModel,
    projection: Projection,
    binding: RenderBinding,
  ): Promise<void> {
    const element = root.containerEl.ownerDocument.createElement('div'),
      component = new Component();
    element.className = 'markdown-rendered';
    const generated: { path: string; docId?: string } = { path: root.context.sourcePath };
    this.generated.set(element, generated);
    component.load();
    const job: ProjectionJob = { document, revision, component, task: Promise.resolve() };
    root.pending = job;
    job.task = (async () => {
      let installed: Presentation | undefined;
      try {
        await this.host.renderMarkdown(
          projection.source,
          element,
          root.context.sourcePath,
          component,
        );
        if (!this.current(root, revision)) {
          component.unload();
          return;
        }
        root.restore();
        const original = [...root.containerEl.childNodes];
        root.containerEl.replaceChildren(element);
        const patch = this.present(
          element,
          binding,
          generated.docId ?? binding.document.key,
          root.context.sourcePath,
          {
            section: projection.section,
          },
        );
        installed = {
          document,
          element,
          projection,
          restore: () => {
            patch.restore();
            component.unload();
            if (element.parentElement === root.containerEl)
              root.containerEl.replaceChildren(...original);
          },
        };
        root.presentation = installed;
        this.report(binding);
        await this.capabilities.inspect(element);
      } catch (error) {
        if (installed && root.presentation === installed) root.restore();
        component.unload();
        throw error;
      } finally {
        if (root.pending === job) root.pending = undefined;
      }
    })();
    await job.task;
  }
  private report(binding: RenderBinding): void {
    for (const issue of binding.issues) this.host.registry.diagnostics.add(issue);
  }
  private release(root: RenderRoot): void {
    if (this.roots.get(root.containerEl) !== root) return;
    this.roots.delete(root.containerEl);
    root.task = undefined;
    root.begin();
    root.restore();
  }
  uses(path: string): boolean {
    return [...this.roots.values()].some((root) => root.context.sourcePath === path);
  }
  async refresh(
    path?: string,
    embedsOnly = false,
    matches?: (source: string) => boolean,
  ): Promise<void> {
    const scopes = new Map<HTMLElement, MarkdownPostProcessorContext>();
    for (const [element, root] of this.roots) {
      if (matches && root.presentation && !matches(root.presentation.document.source)) continue;
      if (path && root.context.sourcePath !== path) continue;
      if (!embedsOnly || element.closest('.internal-embed')) scopes.set(element, root.context);
    }
    await Promise.all([...scopes].map(([element, context]) => this.render(element, context, true)));
  }
  dispose(): boolean {
    const projected = [...this.roots.values()].some((root) => root.presentation?.projection);
    this.stopped = true;
    this.preparations.clear();
    for (const root of [...this.roots.values()]) {
      this.release(root);
      root.unload();
    }
    return projected;
  }
}
