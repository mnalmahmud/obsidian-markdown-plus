import { FileView, type App, type HeadingCache } from 'obsidian';
import { replaceMethod } from '../../core/hooks';
import type { NumberingRegistry } from '../../core/registry';
import type { DocumentModel } from '../../core/types';
import { parseAttributeList } from '../../document/attributes';
import { headingNumber } from '../../document/headings';
import { numbersChanged } from '../../view/feature';
import { PresentationPatch } from '../../view/patch';

interface OutlineView extends FileView {
  cachedHeadingDom: readonly { heading: HeadingCache; innerEl?: HTMLElement }[];
  getHeadings: () => HeadingCache[];
}

function outlineView(view: unknown): view is OutlineView {
  if (!(view instanceof FileView)) return false;
  const candidate = view as Partial<OutlineView>;
  return typeof candidate.getHeadings === 'function' && Array.isArray(candidate.cachedHeadingDom);
}

/** Obsidian keeps `{#sec:id}` in a heading's name. The Outline shows the name without it. */
function headingText(name: string): string {
  const at = name.lastIndexOf('{');
  const attributes = at < 0 ? undefined : parseAttributeList(name.slice(at).trim());
  return attributes ? name.slice(0, at).trimEnd() : name;
}

function attach(
  app: App,
  view: OutlineView,
  prepare: (source: string) => Promise<DocumentModel>,
  registry: NumberingRegistry,
  enabled: () => boolean,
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
    const needed =
      !!metadata &&
      (metadata.frontmatter?.numberSections === true ||
        !!metadata.headings?.some(({ heading }) => headingText(heading) !== heading));
    if (file !== currentFile || !needed) patch.restore();
    currentFile = file;
    if (!file || !metadata || !needed) return;

    const document = await prepare(await app.vault.cachedRead(file));
    if (
      request !== revision ||
      view.file !== file ||
      app.metadataCache.getFileCache(file) !== metadata
    )
      return;

    patch.restore();
    patch = new PresentationPatch();
    const rows: OutlineView['cachedHeadingDom'] = view.cachedHeadingDom;
    if (!Array.isArray(view.cachedHeadingDom)) return;
    const headings = new Map(document.outline?.map((heading) => [heading.from, heading])),
      nativeHeadings = new Set(metadata.headings);
    for (const { heading: native, innerEl } of rows) {
      if (!innerEl?.classList.contains('tree-item-inner') || !nativeHeadings.has(native)) continue;
      const heading = headings.get(native.position.start.offset);
      if (!heading || heading.level !== native.level) continue;
      const text = innerEl.lastChild;
      if (text?.nodeType === 3) {
        const shown = headingText((text as Text).data);
        if (shown !== (text as Text).data) patch.text(text as Text, shown);
      }
      if (heading.numbers)
        patch.attribute(
          innerEl,
          'data-markdown-plus-outline-number',
          headingNumber(heading.numbers, heading.context.system, registry),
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
  const renumbered = app.workspace.on(numbersChanged, queue);
  queue();
  return {
    dispose() {
      active = false;
      app.workspace.offref(renumbered);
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
        panels.set(view, attach(app, view, prepare, registry, enabled));
      } catch (error) {
        registry.diagnostics.add(`Outline numbering: ${String(error)}`);
      }
    }
  };
  const layout = app.workspace.on('layout-change', scan);
  app.workspace.onLayoutReady(scan);
  return {
    dispose() {
      active = false;
      app.workspace.offref(layout);
      for (const panel of panels.values()) panel.dispose();
      panels.clear();
    },
  };
}
