import {
  parseLinktext,
  type App,
  resolveSubpath,
  type CachedMetadata,
  type Plugin,
  type Workspace,
} from 'obsidian';
import { dataProperty, replaceMethod } from '../core/hooks';
import type { DocumentModel, Span } from '../core/types';

/** `#^first..^last` names two blocks and everything between them. */
const blockRange = /^#(\^[^#^]+)\.\.(\^[^#^]+)$/;

/** `#^table:Row.Column` names a cell. Its link leads to the table. */
const cell = /^#(\^[\w-]+):.+$/;

/**
 * Obsidian finds no range, so a link to one opens its first block. It also finds no block inside a
 * callout, so that link gets the position of the block.
 */
export function openBlocks(
  { workspace, metadataCache, vault }: App,
  prepare: (source: string) => Promise<DocumentModel>,
) {
  const original = dataProperty(workspace, 'openLinkText') as Workspace['openLinkText'];
  return replaceMethod(
    workspace,
    'openLinkText',
    function (this: Workspace, link, sourcePath, newLeaf, state) {
      const { path, subpath } = parseLinktext(link),
        first = (blockRange.exec(subpath) ?? cell.exec(subpath))?.[1],
        block = first ? '#' + first : subpath,
        open = (view = state) =>
          original.call(this, first ? path + block : link, sourcePath, newLeaf, view);
      const file = block.startsWith('#^') && metadataCache.getFirstLinkpathDest(path, sourcePath),
        cache = file && metadataCache.getFileCache(file);
      if (!cache || resolveSubpath(cache, block)) return open();
      return vault
        .cachedRead(file)
        .then(prepare)
        .then((model) => {
          const id = block.slice(2).toLowerCase(),
            span = model.anchors.quoted[id] ?? model.anchors.blocks[id];
          if (!span) return;
          const { start, end } = position(model, span);
          return {
            ...state,
            eState: { ...state?.eState, line: start.line, startLoc: start, endLoc: end },
          };
        })
        .catch(() => undefined)
        .then(open);
    },
  );
}

function position({ lineOffsets }: DocumentModel, span: Span) {
  const location = (offset: number) => {
    let low = 0,
      high = lineOffsets.length;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (lineOffsets[middle] <= offset) low = middle;
      else high = middle;
    }
    return { offset, line: low, col: offset - lineOffsets[low] };
  };
  return { start: location(span.from), end: location(span.to) };
}

/** The end of a block with its ID. An ID on a line of its own may number the block. */
function throughId({ source }: DocumentModel, to: number): number {
  return to + (/^[\s>]*\^[\w-]+[ \t]*(?:\r?\n|$)/.exec(source.slice(to))?.[0].length ?? 0);
}

/** Keep native anchor matching, with positions from the current semantic model. */
export function resolveAnchor(
  model: DocumentModel,
  link: string,
): { from: number; to?: number; quote?: number } | undefined {
  const subpath = parseLinktext(link).subpath.replace(cell, '#$1');
  const range = blockRange.exec(subpath);
  if (range) {
    const ids = range.slice(1),
      native = ids.map((id) => resolveAnchor(model, '#' + id)),
      quoted = ids.map((id) => model.anchors.quoted[id.slice(1).toLowerCase()]);
    const [first, last] = native
      .map((end, at) => {
        const other = native[1 - at] ?? quoted[1 - at];
        // The last ID in a quote also names the whole quote, but not for a range inside the quote.
        const around = end && other && end.from <= other.from && end.to! > other.to!;
        return end && !around ? end : (quoted[at] ?? end);
      })
      .sort((a, b) => (a?.from ?? 0) - (b?.from ?? 0));
    if (!first || !last) return;
    return { ...first, to: throughId(model, Math.max(first.to!, last.to!)) };
  }
  if (!subpath) return { from: 0, to: model.source.length };
  const cache: CachedMetadata = {
    headings: model.anchors.headings.map((heading) => ({
      ...heading,
      position: position(model, heading),
    })),
    blocks: Object.fromEntries(
      Object.entries(model.anchors.blocks).map(([id, span]) => [
        id,
        { id, position: position(model, span) },
      ]),
    ),
  };
  const section = resolveSubpath(cache, subpath);
  if (!section) {
    const quoted = subpath.startsWith('#^') && model.anchors.quoted[subpath.slice(2).toLowerCase()];
    return quoted ? { ...quoted, to: throughId(model, quoted.to) } : undefined;
  }
  const to = section.end?.offset;
  return {
    from: section.start.offset,
    to: section.type === 'block' ? throughId(model, to!) : to,
  };
}

/** The link that a page preview shows. Unlike an embed, the preview does not name it. */
export function previewLinks(plugin: Plugin) {
  const { workspace, metadataCache } = plugin.app,
    links = new WeakMap<Element, string>();
  let last: { linktext: string; sourcePath?: string } | undefined;
  plugin.registerEvent(
    workspace.on('hover-link' as 'quit', (hovered: unknown) => {
      const { linktext, sourcePath } = hovered as NonNullable<typeof last>;
      last = { linktext, sourcePath };
    }),
  );
  return (element: HTMLElement, path: string): string | undefined => {
    const popover = element.closest('.markdown-embed')?.closest('.hover-popover');
    if (!popover) return;
    if (!links.has(popover) && last) {
      const { linktext, sourcePath = '' } = last,
        target = parseLinktext(linktext).path;
      if (
        (target ? metadataCache.getFirstLinkpathDest(target, sourcePath)?.path : sourcePath) ===
        path
      )
        links.set(popover, linktext);
    }
    return links.get(popover);
  };
}
