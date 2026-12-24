import type { DocumentModel, PreparedBlock, BlockPlan, Span } from '../core/types';
import type { NumberingRegistry } from '../core/registry';
import { referenceParts } from '../features/references/format';
import { headingNumber } from '../features/navigation/format';

type SemanticDocument = Omit<DocumentModel, 'blocks'>;

/** Reuse source order while avoiding a whole-index scan for every preview. */
function ranges<T>(values: readonly T[], span: (value: T) => Span) {
  const entries = values.map((value, order) => ({ value, order, ...span(value), reach: 0 }));
  entries.sort((a, b) => a.from - b.from);
  let reach = -Infinity;
  for (const entry of entries) entry.reach = reach = Math.max(reach, entry.to);
  return (range: Span, overlapping = false): T[] => {
    let lo = 0,
      hi = entries.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const before = overlapping
        ? entries[mid].reach <= range.from
        : entries[mid].from < range.from;
      if (before) lo = mid + 1;
      else hi = mid;
    }
    const matches = [];
    for (let i = lo; i < entries.length; i++) {
      const entry = entries[i];
      if (overlapping ? entry.from >= range.to : entry.from > range.to) break;
      if (overlapping ? entry.to > range.from : entry.to <= range.to) matches.push(entry);
    }
    return matches.sort((a, b) => a.order - b.order).map((entry) => entry.value);
  };
}

/** Prepare display decisions once, after structural/context indexing has completed. */
export function preparePresentation(
  document: SemanticDocument,
  registry: NumberingRegistry,
): DocumentModel {
  const glossary = new Map(
    document.glossaryDefinitions?.map((definition) => [definition.key, definition]),
  );
  const markup = document.markup.map((mark) => {
    if (mark.heading) {
      const { numbers, context } = mark.heading;
      return {
        ...mark,
        prefix: headingNumber(numbers, context.system, registry) + ' ',
        plainPrefix: numbers.join('.') + ' ',
      };
    }
    if (mark.documentReference) {
      const parts = (plain = false) =>
        referenceParts(
          mark.documentReference!,
          document.targets ?? new Map(),
          document.referenceOptions ?? {},
          (target, value) => registry.format(value, plain ? 'latn' : target.context!.system).text,
        );
      const localized = parts(),
        plain = parts(true);
      if (localized.length) {
        const links = localized.map((part, index) => ({
          text: part.text,
          plainText: plain[index].text,
          separator: part.separator,
          target: document.targets!.get(part.id)!.target,
        }));
        return {
          ...mark,
          links,
          text: localized.map((p) => p.separator + p.text).join(''),
          plainText: plain.map((p) => p.separator + p.text).join(''),
          target: links[0].target,
        };
      }
    }
    const term = mark.glossaryReference && glossary.get(mark.glossaryReference);
    if (term)
      return {
        ...mark,
        target: term.from,
        links: [{ text: mark.text!, plainText: mark.text!, target: term.from }],
      };
    const example = mark.exampleReference && document.examples.get(mark.exampleReference);
    return example
      ? {
          ...mark,
          text: `(${registry.format(example.ordinal, example.context.system).text})`,
          plainText: `(${example.ordinal})`,
          target: example.target,
        }
      : mark;
  });
  const model = { ...document, markup };
  let presentationThrough: number | undefined;
  const previews = markup.filter((mark): mark is BlockPlan => mark.preview === true);
  if (!previews.length) return { ...model, blocks: [] };
  {
    presentationThrough = 0;
    for (const ranges of [
      markup,
      document.outline ?? [],
      document.anchors.headings,
      Object.values(document.anchors.blocks),
      document.lists,
      document.definitions,
      document.divs,
      document.attributeDefinitions ?? [],
      document.glossaryDefinitions ?? [],
      document.citations,
      document.frontmatter ? [document.frontmatter] : [],
    ])
      for (const range of ranges) presentationThrough = Math.max(presentationThrough, range.to);
    for (const target of document.targets?.values() ?? [])
      presentationThrough = Math.max(presentationThrough, target.target);
    for (const example of document.examples.values())
      presentationThrough = Math.max(presentationThrough, example.target);
    for (const note of document.footnotes)
      for (const ref of note.references)
        presentationThrough = Math.max(presentationThrough, ref.to);
  }
  const common = JSON.stringify([
    model.metadata,
    model.referenceOptions,
    model.environment,
    model.citations,
    [...model.examples],
  ]);
  const itemsIn = ranges(model.lists, (item) => item),
    targets = [...(model.targets?.values() ?? [])],
    targetsIn = ranges(targets, (target) => ({ from: target.target, to: target.target })),
    textIn = ranges(
      markup.filter((mark) => mark.text !== undefined),
      (mark) => mark,
    ),
    containersAt = ranges(
      markup.filter((mark) => mark.kind === 'container'),
      (mark) => mark,
    ),
    noteRefs = ranges(
      model.footnotes.flatMap((note) => note.references.map((ref) => ({ note, ref }))),
      (pair) => pair.ref,
    );
  const noteKeys = new Map<string, string>();
  const noteDependencies = (mark: BlockPlan) => {
    const notes =
      mark.collection && mark.feature === 'footnotes'
        ? model.footnotes
        : [...new Set(noteRefs(mark).map((pair) => pair.note))].sort(
            (a, b) => a.ordinal - b.ordinal,
          );
    const key = notes.map((note) => note.id).join('\u0000');
    const known = noteKeys.get(key);
    if (known !== undefined) return known;
    const definitions = new Map<string, string>();
    const require = (id: string) => {
      if (definitions.has(id)) return;
      const definition = model.indexes.definitions.get(id);
      if (!definition) return;
      definitions.set(id, model.source.slice(definition.from, definition.to));
      definition.dependencies.forEach(require);
    };
    notes.forEach((note) => require(note.id));
    const value = JSON.stringify([
      notes.map((note) => [
        note.id,
        note.ordinal,
        note.context,
        note.references.map((ref) => [
          ref.occurrence,
          ref.inline ? model.source.slice(ref.from, ref.to) : undefined,
        ]),
      ]),
      [...definitions],
    ]);
    noteKeys.set(key, value);
    return value;
  };
  const blocks: PreparedBlock[] = previews.map((mark) => ({
    markup: mark,
    dependencies: common,
    signature: JSON.stringify([
      noteDependencies(mark),
      model.source.slice(mark.from, mark.to),
      mark.attributes,
      mark.from,
      mark.to,
      itemsIn(mark, true),
      targetsIn(mark),
      containersAt(mark, true)
        .filter((parent) => parent.from < mark.from && parent.to > mark.to)
        .map((parent) => parent.attributes),
      ...(mark.collection ? [model.outline, [...(model.targets ?? [])]] : []),
      textIn(mark).map((child) => [child.text, child.links, child.target]),
    ]),
  }));
  return { ...model, blocks, presentationThrough };
}
