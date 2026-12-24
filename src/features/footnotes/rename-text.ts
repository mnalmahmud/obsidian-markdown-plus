import type { DocumentModel, Span } from '../../core/types';

export const footnoteIdPrefix = (source: string) => /^[^\s[\]\\`#<>]*/u.exec(source)![0];
export const validFootnoteId = (source: string) =>
  !!source && footnoteIdPrefix(source).length === source.length;

export function footnoteAt(model: DocumentModel, offset: number) {
  const reference = model.namedFootnoteReferences?.find(
    ({ from, to }) => offset >= from && offset < to,
  );
  const definition = reference
    ? model.indexes.definitions.get(reference.id)
    : model.definitions.find(
        ({ marker }) => marker && offset >= marker.from - 2 && offset <= marker.to + 1,
      );
  if (definition?.marker && !definition.ambiguous) return definition;
}

export function renameFootnote(
  model: DocumentModel,
  id: string,
  name: string,
  analyze: (source: string) => DocumentModel | undefined,
): { changes: (Span & { text: string })[] } | { error: string } {
  const definition = model.indexes.definitions.get(id);
  if (!definition?.marker || definition.ambiguous)
    return { error: 'This footnote has no unique definition.' };
  if (!validFootnoteId(name))
    return { error: 'Enter a valid footnote ID without spaces or Markdown delimiters.' };
  const target = name.toLowerCase();
  const references = model.namedFootnoteReferences ?? [];
  if (
    target !== id &&
    (model.indexes.definitions.has(target) || references.some((ref) => ref.id === target))
  )
    return { error: 'This footnote ID is already in use.' };
  const ranges = [
    definition.marker,
    ...references
      .filter((ref) => ref.id === id)
      .map(({ from, to }) => ({ from: from + 2, to: to - 1 })),
  ].sort((a, b) => a.from - b.from);
  const changes = [];
  let source = '',
    cursor = 0;
  const expected = new Set<number>();
  for (const range of ranges) {
    source += model.source.slice(cursor, range.from);
    expected.add(source.length);
    source += name;
    if (model.source.slice(range.from, range.to) !== name) changes.push({ ...range, text: name });
    cursor = range.to;
  }
  if (!changes.length) return { changes };
  const after = analyze(source + model.source.slice(cursor));
  const renamed = after?.indexes.definitions.get(target);
  if (renamed?.marker && !renamed.ambiguous) expected.delete(renamed.marker.from);
  for (const ref of after?.namedFootnoteReferences ?? [])
    if (ref.id === target) expected.delete(ref.from + 2);
  if (expected.size)
    return { error: 'Obsidian could not read the renamed footnote at every location.' };
  return { changes };
}
