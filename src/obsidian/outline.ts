import { FileView, type App, type HeadingCache } from 'obsidian';
import { replaceMethod } from '../core/hooks';
import type { NumberingRegistry } from '../core/registry';
import type { DocumentModel } from '../core/types';
import { headingNumber } from '../features/navigation/format';
import { PresentationPatch } from '../rendering/patch';

interface OutlineView extends FileView {
  cachedHeadingDom: readonly { heading: HeadingCache; innerEl: HTMLElement }[];
  getHeadings(): HeadingCache[];
}

function outlineView(view: unknown): view is OutlineView {
  if (!(view instanceof FileView)) return false;
  const candidate = view as Partial<OutlineView>;
  return typeof candidate.getHeadings === 'function' && Array.isArray(candidate.cachedHeadingDom);
}

function attach(
  app: App,
  view: OutlineView,
  prepare: (source: string) => Promise<DocumentModel>,
  registry: NumberingRegistry,
  enabled: () => boolean,
  localize: () => boolean,
) {
  let patch = new PresentationPatch();
  let currentFile = view.file;
  let revision = 0;
  let active = true;
  let queued = false;
  const refresh = async () => {
    const request = ++revision;
    const file = view.file;
    const metadata = file && enabled() && app.metadataCache.getFileCache(file);
    if (file !== currentFile || !metadata || metadata.frontmatter?.numberSections !== true)
      patch.restore();
    currentFile = file;
    if (!file || !metadata || metadata.frontmatter?.numberSections !== true) return;

    const document = await prepare(await app.vault.cachedRead(file));
    if (
      request !== revision ||
      view.file !== file ||
      app.metadataCache.getFileCache(file) !== metadata
    )
      return;

    patch.restore();
    patch = new PresentationPatch();
    if (!Array.isArray(view.cachedHeadingDom)) return;
    const numbers = new Map(
        document.outline
          ?.filter((heading) => heading.numbers)
          .map((heading) => [heading.from, heading]),
      ),
      nativeHeadings = new Set(metadata.headings),
      local = localize();
    for (const row of view.cachedHeadingDom) {
      if (!row?.innerEl?.classList?.contains('tree-item-inner') || !nativeHeadings.has(row.heading))
        continue;
      const heading = numbers.get(row.heading.position.start.offset);
      if (heading?.numbers && heading.level === row.heading.level)
        patch.attribute(
          row.innerEl,
          'data-extended-markdown-outline-number',
          headingNumber(heading.numbers, local ? heading.context.system : 'latn', registry),
        );
    }
  };
  const queue = () => {
    if (queued || !active) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (active)
        void refresh().catch((error) =>
          registry.diagnostics.add(`Outline numbering: ${String(error)}`),
        );
    });
  };
  const nativeHeadings = view.getHeadings;
  const restore = replaceMethod(view, 'getHeadings', function (this: OutlineView) {
    const headings = nativeHeadings.call(this);
    // The native view reconciles cachedHeadingDom synchronously after obtaining the headings.
    queue();
    return headings;
  });
  queue();
  return {
    refresh: queue,
    dispose() {
      active = false;
      revision++;
      restore();
      patch.restore();
    },
  };
}

/** Decorate existing Outline rows after its native heading cache is reconciled. */
export function installOutlineNumbers(
  app: App,
  prepare: (source: string) => Promise<DocumentModel>,
  registry: NumberingRegistry,
  enabled: () => boolean,
  localize: () => boolean,
) {
  const panels = new Map<OutlineView, ReturnType<typeof attach>>();
  let active = true;
  const scan = () => {
    if (!active) return;
    const views = new Set(app.workspace.getLeavesOfType('outline').map((leaf) => leaf.view));
    for (const [view, panel] of panels) {
      if (views.has(view)) continue;
      panel.dispose();
      panels.delete(view);
    }
    for (const view of views) {
      if (!outlineView(view) || panels.has(view)) continue;
      try {
        panels.set(view, attach(app, view, prepare, registry, enabled, localize));
      } catch (error) {
        registry.diagnostics.add(`Outline numbering: ${String(error)}`);
      }
    }
  };
  const layout = app.workspace.on('layout-change', scan);
  app.workspace.onLayoutReady(scan);
  return {
    refresh() {
      for (const panel of panels.values()) panel.refresh();
    },
    dispose() {
      active = false;
      app.workspace.offref(layout);
      for (const panel of panels.values()) panel.dispose();
      panels.clear();
    },
  };
}
