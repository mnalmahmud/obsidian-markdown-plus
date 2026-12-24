import type { DocumentModel, Span } from '../../core/types';
import { requiredFootnotes } from '../../document/projection';
import { incomingFootnoteIds } from './clipboard-text';

export class FootnoteExtractionError extends Error {}
export function referenceCounts(references: readonly { id: string }[]) {
  const counts = new Map<string, number>();
  for (const { id } of references) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

export function extractionFootnotes(model: DocumentModel, selection: Span) {
  const inside = ({ from, to }: Span) => from >= selection.from && to <= selection.to;
  const outside = ({ from, to }: Span) => to <= selection.from || from >= selection.to;
  const refs = model.namedFootnoteReferences ?? [];
  // The native block can include the newline after its last line.
  const body = <T extends Span>(def: T) => ({
    ...def,
    to: def.from + model.source.slice(def.from, def.to).replace(/[\r\n]+$/, '').length,
  });
  const definitions = model.definitions.map(body);
  if ([...definitions, ...refs].some((part) => !inside(part) && !outside(part)))
    throw new FootnoteExtractionError('Select complete footnote references and definitions.');
  const moved = definitions.filter(inside);
  const selected = refs.filter(inside);
  const carried = requiredFootnotes(
    model,
    [...selected, ...moved].map(({ id }) => id),
  ).map(body);
  if (carried.some(({ ambiguous }) => ambiguous))
    throw new FootnoteExtractionError(
      'Give duplicate footnote definitions unique IDs before extracting.',
    );
  const retained = requiredFootnotes(
    model,
    [...refs.filter(outside), ...definitions.filter(outside)].map(({ id }) => id),
  )
    .map(body)
    .filter(inside);
  return { carried, retained, selected: referenceCounts(selected) };
}

export function mergeFootnoteIds(incoming: DocumentModel, destination: DocumentModel) {
  const ids = incoming.definitions.map(({ id }) => id);
  const renamed = incomingFootnoteIds(incoming, destination, ids);
  const edits: (Span & { text: string })[] = [];
  for (const { id, marker, ambiguous } of incoming.definitions) {
    const name = renamed.get(id);
    if (ambiguous || (name && !marker))
      throw new FootnoteExtractionError(
        'Give incoming footnote definitions unique IDs before extracting.',
      );
    if (name && marker) edits.push({ ...marker, text: name });
  }
  for (const { from, to, id } of incoming.namedFootnoteReferences ?? []) {
    const name = renamed.get(id);
    if (name) edits.push({ from: from + 2, to: to - 1, text: name });
  }
  let text = incoming.source;
  for (const edit of edits.sort((a, b) => b.from - a.from))
    text = text.slice(0, edit.from) + edit.text + text.slice(edit.to);
  const references = referenceCounts(incoming.namedFootnoteReferences ?? []);
  return {
    text,
    definitions: new Map(ids.map((id) => [renamed.get(id) ?? id, references.get(id) ?? 0])),
  };
}
