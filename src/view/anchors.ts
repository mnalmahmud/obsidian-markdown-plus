import { parseLinktext, resolveSubpath, type CachedMetadata } from 'obsidian';
import type { DocumentModel, Span } from '../core/types';

/** Keep native anchor matching, with positions from the current semantic model. */
export function resolveAnchor(model: DocumentModel, link: string) {
  const subpath = parseLinktext(link).subpath;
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
