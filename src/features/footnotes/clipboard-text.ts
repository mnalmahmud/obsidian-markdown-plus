import type { DocumentModel, Span } from '../../core/types';

import { externalFootnotes } from '../../document/projection';

export function copyWithFootnotes(model: DocumentModel, from: number, to: number) {
  const definitions = externalFootnotes(model, from, to);
  if (!definitions.length) return;
  return appendDefinitions(
    model.source.slice(from, to),
    definitions.map(({ from, to }) => model.source.slice(from, to)),
  );
}

export function appendDefinitions(text: string, definitions: readonly string[]) {
  for (const definition of definitions) {
    if (!text.endsWith('\n')) text += '\n';
    if (!text.endsWith('\n\n')) text += '\n';
    text += standaloneDefinition(definition);
  }
  return text;
}

function standaloneDefinition(text: string) {
  const quote = /^(?:[ \t]*>[ \t]?)+(?=[ \t]*\[\^)/.exec(text)?.[0];
  if (!quote) return text;
  const depth = quote.split('>').length - 1;
  return text
    .split('\n')
    .map((line) => {
      for (let level = 0; level < depth; level++) line = line.replace(/^[ \t]*>[ \t]?/, '');
      return line;
    })
    .join('\n');
}

type Edit = Span & { text: string };

/** Allocate IDs against both documents so an incoming rename cannot capture another reference. */
export function incomingFootnoteIds(
  incoming: DocumentModel,
  destination: DocumentModel,
  ids: Iterable<string>,
) {
  const used = new Set([
    ...destination.definitions.map(({ id }) => id),
    ...(destination.namedFootnoteReferences ?? []).map(({ id }) => id),
  ]);
  const reserved = new Set([
    ...used,
    ...incoming.definitions.map(({ id }) => id),
    ...(incoming.namedFootnoteReferences ?? []).map(({ id }) => id),
  ]);
  const renamed = new Map<string, string>();
  for (const id of new Set(ids)) {
    if (!used.has(id)) continue;
    let suffix = 2,
      next: string;
    const number = /^\d+$/.test(id) ? Number(id) : NaN;
    do {
      next = Number.isSafeInteger(number + suffix - 1)
        ? String(number + suffix - 1)
        : id + '-' + suffix;
      suffix++;
    } while (reserved.has(next));
    reserved.add(next);
    renamed.set(id, next);
  }
  return renamed;
}

export function pasteWithFootnotes(
  analyze: (source: string) => DocumentModel | undefined,
  source: string,
  selection: Span,
  clipboard: string,
): { edits: Edit[]; cursor: number } | undefined {
  if (!clipboard.includes('[^')) return;
  const incoming = analyze(clipboard.replace(/\r\n?/g, '\n'));
  if (!incoming?.definitions.length) return;
  const references = incoming.namedFootnoteReferences ?? [];
  const definitions = [...incoming.definitions].sort((a, b) => a.from - b.from);
  const start = definitions[0].from;
  const prose = incoming.source.slice(0, start).replace(/\n[ \t\n]*$/, '');
  if (!/\n[ \t]*\n/.test(incoming.source.slice(prose.length, start))) return;
  for (let i = 0; i < definitions.length; i++) {
    const def = definitions[i];
    if (
      !/^\[\^[^\]\n]+\]:/.test(incoming.source.slice(def.from, def.to)) ||
      (def.from > 0 && incoming.source[def.from - 1] !== '\n') ||
      incoming.source.slice(def.to, definitions[i + 1]?.from).trim()
    )
      return;
  }
  const carried = new Set(definitions.map(({ id }) => id));
  if (!references.some((ref) => ref.to <= prose.length && carried.has(ref.id))) return;
  const destination = analyze(source);
  if (!destination) return;
  const renamed = incomingFootnoteIds(incoming, destination, [
    ...carried,
    ...references.map(({ id }) => id),
  ]);
  const rewrite = (range: Span, header?: { id: string }) => {
    const edits = references.filter((ref) => ref.from >= range.from && ref.to <= range.to);
    let cursor = range.from;
    let text = '';
    const expected: (Span & { id: string })[] = [];
    if (header) {
      const end = incoming.source.indexOf(']:', range.from) + 2;
      text = renamed.has(header.id)
        ? '[^' + renamed.get(header.id) + ']:'
        : incoming.source.slice(cursor, end);
      cursor = end;
    }
    for (const ref of edits.sort((a, b) => a.from - b.from)) {
      if (ref.from < cursor) continue;
      text += incoming.source.slice(cursor, ref.from);
      const from = text.length;
      text += renamed.has(ref.id)
        ? '[^' + renamed.get(ref.id) + ']'
        : incoming.source.slice(ref.from, ref.to);
      if (carried.has(ref.id))
        expected.push({ from, to: text.length, id: renamed.get(ref.id) ?? ref.id });
      cursor = ref.to;
    }
    return { text: text + incoming.source.slice(cursor, range.to), expected };
  };
  const body = rewrite({ from: 0, to: prose.length });
  const { from, to } = selection;
  const updated = source.slice(0, from) + body.text + source.slice(to);
  let suffix = '';
  const expected = body.expected.map((ref) => ({ ...ref, from: from + ref.from }));
  const appended = new Map<string, number>();
  for (const def of definitions) {
    const end = suffix || updated;
    suffix += end.endsWith('\n\n') ? '' : end.endsWith('\n') ? '\n' : '\n\n';
    const offset = updated.length + suffix.length;
    appended.set(renamed.get(def.id) ?? def.id, offset);
    const part = rewrite(def, def);
    expected.push(...part.expected.map((ref) => ({ ...ref, from: offset + ref.from })));
    suffix += part.text;
  }
  // Verify that the insertion context and the end of the note actually accept the references and definitions.
  const result = analyze(updated + suffix);
  if (!result) return;
  const resolved = new Map(result.namedFootnoteReferences?.map(({ from, id }) => [from, id]));
  if (
    expected.some(({ from, id }) => resolved.get(from) !== id) ||
    [...appended].some(([id, from]) => result.indexes.definitions.get(id)?.from !== from)
  )
    return;
  return {
    edits:
      to === source.length
        ? [{ from, to, text: body.text + suffix }]
        : [
            { from, to, text: body.text },
            { from: source.length, to: source.length, text: suffix },
          ],
    cursor: from + body.text.length,
  };
}
