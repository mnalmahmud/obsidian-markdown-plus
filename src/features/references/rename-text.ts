import type { DocumentModel } from '../../core/types';
import { parseCitation } from '../../document/citations';

export function crossReferenceAt(model: DocumentModel, offset: number) {
  const key = model.crossReferenceKeys?.find(({ from, to }) => offset >= from - 1 && offset <= to);
  const target = key
    ? model.targets?.get(key.id)
    : [...(model.targets?.values() ?? [])].find(
        ({ marker }) => marker && offset >= marker.from - 1 && offset <= marker.to,
      );
  return target?.marker ? target : undefined;
}

export function renameCrossReference(
  model: DocumentModel,
  id: string,
  name: string,
  analyze: (source: string) => DocumentModel | undefined,
) {
  const target = model.targets?.get(id);
  if (!target?.marker) return { error: 'This reference has no unique, directly authored target.' };
  if (name === id) return { changes: [] };
  const parsed = parseCitation('@' + name, new Map());
  if (!name.startsWith(target.kind + ':') || parsed?.items[0].id !== name)
    return { error: 'Keep the ' + target.kind + ': prefix and enter a valid reference ID.' };
  const references = model.crossReferenceKeys ?? [];
  if (model.targets?.has(name) || references.some((key) => key.id === name))
    return { error: 'This reference ID is already in use.' };
  const changes = [target.marker, ...references.filter((key) => key.id === id)]
    .sort((a, b) => a.from - b.from)
    .map(({ from, to }) => ({
      from,
      to,
      // `@Fig:id` keeps its capital letter.
      text: model.source[from] + name.slice(1),
    }));
  let source = '',
    cursor = 0,
    marker = -1;
  const expected = new Set<number>();
  for (const edit of changes) {
    source += model.source.slice(cursor, edit.from);
    if (edit.from === target.marker.from) marker = source.length;
    else expected.add(source.length);
    source += edit.text;
    cursor = edit.to;
  }
  const after = analyze(source + model.source.slice(cursor));
  const renamed = after?.targets?.get(name);
  for (const key of after?.crossReferenceKeys ?? []) if (key.id === name) expected.delete(key.from);
  if (
    renamed?.marker?.from !== marker ||
    renamed.ordinal !== target.ordinal ||
    after?.targets?.has(id) ||
    after?.crossReferenceKeys?.some((key) => key.id === id) ||
    expected.size
  )
    return { error: 'Obsidian could not resolve the renamed reference at every location.' };
  return { changes };
}
