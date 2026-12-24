import type { DocumentModel, ListModel, ListItem, FootnoteModel, Span } from '../core/types';
import { sourceOffset, type Projection } from './projection';

export interface ListIdentity {
  document?: string;
  key?: string;
  index?: number;
  items: { key?: string; index?: number }[];
}
export interface BoundList {
  list: ListModel;
  items: readonly ListItem[];
}

type OutlineEntry = NonNullable<DocumentModel['outline']>[number];

function indexDocument(document: DocumentModel) {
  return {
    lists: new Map(document.lists.map((list) => [list.index, { list, items: list.items }])),
    ordinals: new Map(document.footnotes.map((note) => [note.ordinal, note])),
    inlineNotes: new Map(
      document.footnotes.flatMap((note) =>
        note.references.filter((ref) => ref.inline).map((ref) => [ref.from, note] as const),
      ),
    ),
    headings: new Map(document.outline?.map((heading) => [heading.index, heading])),
    citations: new Map(document.citations.map((citation) => [citation.index, citation])),
    citationsByPosition: new Map(document.citations.map((citation) => [citation.from, citation])),
  };
}

const indexes = new WeakMap<DocumentModel, ReturnType<typeof indexDocument>>();
function index(document: DocumentModel) {
  let value = indexes.get(document);
  if (!value) {
    value = indexDocument(document);
    indexes.set(document, value);
  }
  return value;
}

/** Render-specific translations never mutate or become part of a semantic document. */
export class RenderBinding {
  readonly issues = new Set<string>();
  private readonly lists: ReadonlyMap<number, BoundList>;
  private readonly ordinals: ReadonlyMap<number, FootnoteModel>;
  private readonly headings: ReadonlyMap<number, OutlineEntry>;
  constructor(
    readonly document: DocumentModel,
    readonly native: DocumentModel = document,
    readonly projection?: Projection,
    readonly range?: Span,
  ) {
    const source = index(document);
    if (native === document && !projection) {
      this.lists = source.lists;
      this.ordinals = source.ordinals;
      this.headings = source.headings;
      return;
    }
    const lists = new Map<number, BoundList>(),
      headings = new Map(source.headings),
      ordinals =
        native.key === document.key ? new Map(source.ordinals) : new Map<number, FootnoteModel>();
    this.lists = lists;
    this.headings = headings;
    this.ordinals = ordinals;
    const byPosition = new Map(document.outline?.map((heading) => [heading.from, heading]));
    for (const local of native.outline ?? []) {
      const from = projection ? sourceOffset(projection, local.from) : local.from;
      const heading = from === undefined ? undefined : byPosition.get(from);
      if (heading) headings.set(local.index, heading);
      else headings.delete(local.index);
    }
    for (const local of native.lists) {
      const bound = local.items.map((item) =>
        document.indexes.items.get(
          projection ? (sourceOffset(projection, item.marker.from) ?? -1) : item.marker.from,
        ),
      );
      if (bound.length && bound.every((item) => item && item.list === bound[0]?.list))
        lists.set(local.index, {
          list: bound[0]!.list,
          items: bound.map((item) => item!.item),
        });
    }
    for (const local of native.footnotes) {
      let target = document.indexes.identifiers.get(local.id);
      if (local.references[0]?.inline) {
        const from = local.references[0].from;
        const origin = projection ? sourceOffset(projection, from) : from;
        target = origin === undefined ? undefined : source.inlineNotes.get(origin);
      }
      if (target) ordinals.set(local.ordinal, target);
    }
  }
  citation(citationIndex: number) {
    const local = index(this.native).citations.get(citationIndex);
    if (!local) return;
    const from = this.projection ? sourceOffset(this.projection, local.from) : local.from;
    return from === undefined ? undefined : index(this.document).citationsByPosition.get(from);
  }
  heading(index: number) {
    return this.headings.get(index);
  }
  list(identity: ListIdentity, section?: Span): BoundList | undefined {
    if (identity.document === this.native.key && identity.index !== undefined) {
      const bound = this.lists.get(identity.index);
      if (bound) {
        const indices = identity.items.map((item, i) => item.index ?? i);
        if (indices.every((index) => bound.items[index]))
          return { list: bound.list, items: indices.map((index) => bound.items[index]) };
      }
    }
    const range = section ?? this.range;
    const eligible = (list: ListModel) => !range || (list.from < range.to && list.to > range.from);
    const candidates = this.document.lists.filter(
      (list) => eligible(list) && identity.key && list.key === identity.key,
    );
    if (candidates.length === 1 && candidates[0].items.length === identity.items.length)
      return { list: candidates[0], items: candidates[0].items };
    // A native block embed may contain a single item from a larger source list.
    if (identity.items.length && identity.items.every((item) => item.key)) {
      const matches = identity.items.map((item) =>
        this.document.lists
          .filter(eligible)
          .flatMap((list) =>
            list.items
              .filter((source) => source.key === item.key)
              .map((source) => ({ list, item: source })),
          ),
      );
      if (
        matches.every((items) => items.length === 1) &&
        matches.every((items) => items[0].list === matches[0][0].list)
      )
        return { list: matches[0][0].list, items: matches.map((items) => items[0].item) };
    }
    this.issues.add('Rendered list has no unique source identity');
  }
  footnote(
    ordinal: number,
    identifier?: string | null,
    document?: string,
  ): FootnoteModel | undefined {
    const named = identifier && this.document.indexes.identifiers.get(identifier.toLowerCase());
    if (named) return named;
    if (document && document !== this.native.key) {
      this.issues.add('Rendered footnote belongs to an unidentified source fragment');
      return;
    }
    return this.ordinals.get(ordinal);
  }
  reference(ordinal: number, occurrence: number) {
    const local = index(this.native).ordinals.get(ordinal)?.references[occurrence];
    const original = this.ordinals.get(ordinal);
    const from =
      local && (this.projection ? sourceOffset(this.projection, local.from) : local.from);
    const reference = original?.references.find((r) => r.from === from);
    return reference && original ? { footnote: original, reference } : undefined;
  }
}
