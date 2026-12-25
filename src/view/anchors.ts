import { parseLinktext, resolveSubpath, type CachedMetadata, type Workspace } from 'obsidian';
import { replaceMethod } from '../core/hooks';
import type { DocumentModel, Span } from '../core/types';

/** `#^first..^last` names two blocks and everything between them. */
const blockRange = /^#(\^[^#^]+)\.\.(\^[^#^]+)$/;

/** Obsidian finds no range, so a link to one opens its first block. */
export function openFirstBlocks(workspace: Workspace) {
  const original = workspace.openLinkText;
  return replaceMethod(workspace, 'openLinkText', function (this: Workspace, link, ...rest) {
    const { path, subpath } = parseLinktext(link),
      first = blockRange.exec(subpath)?.[1];
    return original.call(this, first ? `${path}#${first}` : link, ...rest);
  });
}

/** Keep native anchor matching, with positions from the current semantic model. */
export function resolveAnchor(
  model: DocumentModel,
  link: string,
): { from: number; to?: number } | undefined {
  const subpath = parseLinktext(link).subpath;
  const range = blockRange.exec(subpath);
  if (range) {
    const [first, last] = range
      .slice(1)
      .map((id) => resolveAnchor(model, '#' + id))
      .sort((a, b) => (a?.from ?? 0) - (b?.from ?? 0));
    if (!first || !last) return;
    const to = Math.max(first.to!, last.to!),
      // A table's block ID is on a line of its own, and may number the table.
      id = /^\s*\^[\w-]+[ \t]*(?:\n|$)/.exec(model.source.slice(to));
    return { from: first.from, to: to + (id?.[0].length ?? 0) };
  }
  if (!subpath) return { from: 0, to: model.source.length };
  const location = (offset: number) => {
    let low = 0,
      high = model.lineOffsets.length;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (model.lineOffsets[middle] <= offset) low = middle;
      else high = middle;
    }
    return { offset, line: low, col: offset - model.lineOffsets[low] };
  };
  const position = (span: Span) => ({ start: location(span.from), end: location(span.to) });
  const cache: CachedMetadata = {
    headings: model.anchors.headings.map((heading) => ({
      ...heading,
      position: position(heading),
    })),
    blocks: Object.fromEntries(
      Object.entries(model.anchors.blocks).map(([id, span]) => [
        id,
        { id, position: position(span) },
      ]),
    ),
  };
  const section = resolveSubpath(cache, subpath);
  return section
    ? {
        from: section.start.offset,
        to: section.end?.offset,
      }
    : undefined;
}
