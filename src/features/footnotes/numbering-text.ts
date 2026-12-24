import type { DocumentModel, Span } from '../../core/types';

/** From a reference to the start of its text, or from the text to the first reference. */
export function footnoteJump(model: DocumentModel, offset: number): number | undefined {
  const reference = model.namedFootnoteReferences?.find(
    ({ from, to }) => offset >= from && offset <= to,
  );
  if (reference) {
    const definition = model.indexes.definitions.get(reference.id);
    if (!definition?.marker) return;
    const start = definition.marker.to + 2;
    return start + /^[ \t]*/.exec(model.source.slice(start, definition.to))![0].length;
  }
  const definition = model.definitions.find(({ from, to }) => offset >= from && offset <= to);
  return definition && model.namedFootnoteReferences?.find(({ id }) => id === definition.id)?.from;
}

/** Give numbered footnotes the numbers that readers see. Names such as `[^source]` stay. */
export function renumberFootnotes(
  model: DocumentModel,
  analyze: (source: string) => DocumentModel | undefined,
): { changes: (Span & { text: string })[] } | { error: string } {
  const numeric = (id: string) => /^\d+$/.test(id);
  const numbers = new Map<string, string>();
  for (const note of model.footnotes)
    if (numeric(note.id)) numbers.set(note.id, String(note.ordinal));
  // Texts without a reference come after the last number.
  let next = Math.max(0, ...model.footnotes.map((note) => note.ordinal));
  for (const { id } of model.definitions)
    if (numeric(id) && !numbers.has(id)) numbers.set(id, String(++next));
  const places: (Span & { id: string })[] = [];
  for (const { id, marker, ambiguous } of model.definitions) {
    if (!numbers.has(id)) continue;
    if (!marker || ambiguous) return { error: `Footnote ${id} has more than one text.` };
    places.push({ id, from: marker.from, to: marker.to });
  }
  for (const { id, from, to } of model.namedFootnoteReferences ?? [])
    if (numbers.has(id)) places.push({ id, from: from + 2, to: to - 1 });
  places.sort((a, b) => a.from - b.from);
  const changes: (Span & { text: string })[] = [];
  const expected = new Map<number, string>();
  let source = '',
    at = 0;
  for (const { id, from, to } of places) {
    const text = numbers.get(id)!;
    source += model.source.slice(at, from);
    expected.set(source.length, text);
    source += text;
    if (model.source.slice(from, to) !== text) changes.push({ from, to, text });
    at = to;
  }
  if (!changes.length) return { changes };
  const after = analyze(source + model.source.slice(at));
  for (const { id, marker, ambiguous } of after?.definitions ?? [])
    if (marker && !ambiguous && expected.get(marker.from) === id) expected.delete(marker.from);
  for (const { id, from } of after?.namedFootnoteReferences ?? [])
    if (expected.get(from + 2) === id) expected.delete(from + 2);
  if (expected.size) return { error: 'Obsidian could not read every renumbered footnote.' };
  return { changes };
}
