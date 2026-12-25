import type { NumberingRegistry } from '../core/registry';
import type {
  CitationItem,
  DocumentModel,
  ReferenceKind,
  ReferenceOptions,
  TheoremKind,
} from '../core/types';
export type { ReferenceKind, ReferenceOptions } from '../core/types';
export function advanceSection(
  counters: number[],
  depth: number,
  implicit: boolean,
  manual?: string,
): void {
  if (implicit) for (let i = 0; i < depth - 1; i++) if (!counters[i]) counters[i] = 1;
  counters[depth - 1] = manual === undefined ? counters[depth - 1] + 1 : Number(manual);
  counters.fill(0, depth);
}
/** The generated page id of a referenced target. */
export const referenceId = (scope: string, name: string) =>
  `extended-markdown-reference-${encodeURIComponent(scope)}-${encodeURIComponent(name)}`;
export const theoremKinds: Record<TheoremKind, string> = {
  thm: 'Theorem',
  lem: 'Lemma',
  cor: 'Corollary',
  prp: 'Proposition',
  cnj: 'Conjecture',
  def: 'Definition',
  exm: 'Example',
  exr: 'Exercise',
};
export const referenceKinds: Record<ReferenceKind, string> = {
  fig: 'Figure',
  tbl: 'Table',
  eq: 'Equation',
  lst: 'Listing',
  sec: 'Section',
  ...theoremKinds,
};
export const referenceKind = (id: string) => {
  const kind = /^([a-z]+):./.exec(id)?.[1];
  return kind && Object.hasOwn(referenceKinds, kind) ? (kind as ReferenceKind) : undefined;
};
/** `^fig-flow` on a block numbers it. Sections keep their own names, so `sec` is not one. */
export const blockLabelKind = (id: string) => {
  const kind = /^([a-z]+)-./.exec(id)?.[1];
  return kind && kind !== 'sec' ? referenceKind(kind + ':' + id) : undefined;
};
/** `@Fig:id` refers to `fig:id`. */
export function referenceItem(item: CitationItem): CitationItem {
  const id = item.id.charAt(0).toLowerCase() + item.id.slice(1);
  return id !== item.id && referenceKind(id) ? { ...item, id, capital: true } : item;
}
export interface ReferenceTarget {
  id: string;
  kind: ReferenceKind;
  ordinal: number;
  chapter?: (number | string)[];
  label?: string;
  subfigure?: number;
  context?: { system: string };
}
export function readReferenceOptions(value: unknown): ReferenceOptions {
  const data = value as Record<string, unknown> | undefined,
    prefixes: ReferenceOptions['prefixes'] = {};
  for (const kind of Object.keys(referenceKinds) as ReferenceKind[]) {
    const value = data?.[(kind === 'eq' ? 'eqn' : kind) + 'Prefix'];
    if (typeof value === 'string') prefixes[kind] = [value];
    else if (Array.isArray(value) && value.length && value.every((v) => typeof v === 'string'))
      prefixes[kind] = value;
  }
  const depth = Number(data?.chaptersDepth ?? 1);
  return {
    prefixes,
    chapters: data?.chapters === true,
    chaptersDepth: Number.isInteger(depth) && depth >= 1 && depth <= 6 ? depth : 1,
  };
}
export function alphabetic(value: number): string {
  let text = '';
  for (let n = value; n > 0; n = Math.floor((n - 1) / 26))
    text = String.fromCharCode(97 + ((n - 1) % 26)) + text;
  return text;
}
export function referenceLabel(target: ReferenceTarget, number: (value: number) => string): string {
  return (
    [...(target.chapter ?? []), target.label ?? target.ordinal]
      .map((part) => (typeof part === 'number' ? number(part) : part))
      .join('.') + (target.subfigure ? ` (${alphabetic(target.subfigure)})` : '')
  );
}
export interface ReferencePart {
  id: string;
  text: string;
  separator: string;
}
/** Group only compatible, unaffixed references; ranges keep explicit endpoint links. */
export function referenceParts(
  items: readonly CitationItem[],
  targets: ReadonlyMap<string, ReferenceTarget>,
  options: ReferenceOptions,
  number: (target: ReferenceTarget, value: number) => string,
): ReferencePart[] {
  const result: ReferencePart[] = [];
  for (let at = 0; at < items.length;) {
    const first = items[at],
      target = targets.get(first.id);
    if (!target) return [];
    let end = at + 1;
    const plain = (item: CitationItem) => !item.prefix && !item.suffix;
    if (plain(first))
      while (
        end < items.length &&
        plain(items[end]) &&
        items[end]['suppress-author'] === first['suppress-author'] &&
        targets.get(items[end].id)?.kind === target.kind
      )
        end++;
    const seen = new Set<string>();
    const group = items.slice(at, end).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    const custom = options.prefixes?.[target.kind];
    // A prefix in the reference replaces the default one, as in pandoc-crossref.
    let prefix =
      first['suppress-author'] || first.prefix
        ? ''
        : (custom?.[Math.min(group.length - 1, custom.length - 1)] ??
            (group.length > 1
              ? referenceKinds[target.kind].replace(/y$/, 'ie') + 's'
              : referenceKinds[target.kind])) + ' ';
    if (first.capital) prefix = prefix.replace(/(^|\s)\p{Ll}/gu, (letter) => letter.toUpperCase());
    for (let i = 0; i < group.length; i++) {
      let last = i;
      while (last + 1 < group.length) {
        const next = targets.get(group[last + 1].id)!,
          previous = targets.get(group[last].id)!;
        if (
          next.subfigure ||
          previous.subfigure ||
          next.label !== undefined ||
          previous.label !== undefined ||
          next.ordinal !== previous.ordinal + 1 ||
          JSON.stringify(next.chapter) !== JSON.stringify(previous.chapter) ||
          next.context?.system !== previous.context?.system
        )
          break;
        last++;
      }
      const add = (index: number, separator: string) => {
        const item = group[index],
          t = targets.get(item.id)!;
        result.push({
          id: item.id,
          separator,
          text:
            (index === 0 ? (first.prefix ?? '') + prefix : '') +
            referenceLabel(t, (value) => number(t, value)) +
            (index === group.length - 1 ? (item.suffix ?? '') : ''),
        });
      };
      add(i, i ? ', ' : at ? '; ' : '');
      if (last - i >= 2) {
        add(last, '–');
        i = last;
      }
    }
    at = end;
  }
  return result;
}

/** The name and number of one labelled block, such as "Figure 1". */
export const targetName = (
  id: string,
  { targets = new Map(), referenceOptions = {} }: DocumentModel,
  registry: NumberingRegistry,
): string | undefined =>
  referenceParts(
    [{ id }],
    targets,
    referenceOptions,
    (target, value) => registry.format(value, target.context!.system).text,
  )[0]?.text;
