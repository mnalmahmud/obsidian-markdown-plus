import type { DocumentModel } from '../../core/types';
import type { CitationRequest } from './engine';

/** Definition citations belong where their native note is first referenced. */
export function documentCitations(
  document: DocumentModel,
  noteStyle = document.citations.some((citation) => citation.ordinal !== undefined),
): CitationRequest[] {
  const citations = document.citations.filter((citation) => !citation.unsupported);
  if (noteStyle) citations.sort((a, b) => (a.ordinal ?? a.note ?? 0) - (b.ordinal ?? b.note ?? 0));
  return citations.map((citation) => ({
    items: citation.items,
    narrative: citation.narrative,
    length: citation.length,
    withinNote: citation.withinNote,
    id: 'c' + citation.index,
    note: citation.ordinal ?? citation.note ?? 0,
  }));
}
