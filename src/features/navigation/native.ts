import { plainLabel } from '../../core/labels';
import type { NativeNode } from '../../core/syntax';
import type { SourcePoint } from '../../core/positions';
import { referenceLabel, advanceSection } from '../references/format';

type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): SourcePoint };
const literal = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment', 'yaml']);
const text = (value: string): NativeNode => ({ type: 'text', value });
const element = (
  tag: string,
  children: NativeNode[],
  properties: Record<string, unknown> = {},
): NativeNode => ({
  type: 'paragraph',
  content: 'blocks',
  data: { hName: tag, hProperties: properties },
  children,
});
/** Only standalone collection markers claim blocks; native literal containers run first. */
export function collectionToken(eat: Eat, source: string, silent?: boolean) {
  const line = source.split('\n', 1)[0];
  const toc = /^ {0,3}\{\{TOC(?::([1-6])(?:-([1-6]))?)?\}\}[ \t]*$/.exec(line),
    list = /^ {0,3}\\listof(figures|tables|listings)[ \t]*$/.exec(line);
  if (!toc && !list) return;
  if (toc?.[2] && Number(toc[2]) < Number(toc[1])) return;
  if (silent) return true;
  const kind = toc
    ? 'toc'
    : ({ figures: 'fig', tables: 'tbl', listings: 'lst' } as const)[list![1] as 'figures'];
  return eat(line)({
    ...element('nav', []),
    collection: {
      kind,
      ...(toc?.[1]
        ? {
            levels: Array.from(
              { length: Number(toc[2] ?? toc[1]) - Number(toc[1]) + 1 },
              (_, i) => Number(toc[1]) + i,
            ),
          }
        : {}),
    },
    presentation: { feature: 'navigation', attributes: {}, hidden: [] },
  });
}

function levels(value: unknown): number[] | undefined {
  if (value === undefined) return;
  const result = new Set<number>();
  for (const part of String(value).split(',')) {
    const match = /^\s*([1-6])(?:\.\.([1-6]))?\s*$/.exec(part);
    if (!match || Number(match[2] ?? match[1]) < Number(match[1])) return;
    for (let level = Number(match[1]); level <= Number(match[2] ?? match[1]); level++)
      result.add(level);
  }
  return [...result];
}

/** Number headings once; references, chapter prefixes and contents reuse this index. */
export function prepareHeadings(root: NativeNode, properties: Record<string, unknown>) {
  const counters = [0, 0, 0, 0, 0, 0],
    labels: (string | undefined)[] = [];
  let index = 0;
  const numbered = properties.numberSections === true;
  const requested = Number(properties.sectionsDepth ?? 0),
    chapter = Number(properties.chaptersDepth ?? 1);
  const depth =
    requested < 0
      ? 6
      : requested === 0
        ? Math.max(1, Math.min(6, chapter || 1))
        : Math.max(1, Math.min(6, requested || 1));
  const visit = (node: NativeNode, sections = true) => {
    if (literal.has(node.type) || node.collection) return;
    if (sections && node.type === 'heading' && node.depth) {
      const attributes = node.presentation?.attributes ?? {},
        classes = attributes.className?.split(/\s+/) ?? [];
      const unnumbered = classes.includes('unnumbered');
      if (!unnumbered) advanceSection(counters, node.depth, numbered, attributes.number);
      labels[node.depth - 1] = attributes.label;
      labels.fill(undefined, node.depth);
      const overflow = !counters.slice(0, node.depth).every(Number.isSafeInteger);
      if (overflow)
        (root.diagnostics ??= []).push(
          'Section number exceeds the exact integer range; the heading title is used for references.',
        );
      const parts = overflow
        ? [attributes.label ?? plainLabel(node)]
        : counters.slice(0, node.depth).map((value, at) => labels[at] ?? value);
      node.outline = {
        index: index++,
        title: plainLabel(node),
        ordinal: overflow ? 0 : counters[node.depth - 1],
        parts,
        unnumbered: unnumbered || overflow,
        ...(numbered && !unnumbered && !overflow && node.depth <= depth ? { numbers: parts } : {}),
        excluded: classes.includes('no_toc') || (unnumbered && classes.includes('unlisted')),
      };
      const marker = element('span', [], {
        'data-extended-markdown-heading-target': String(node.outline.index),
      });
      const start =
        node.children?.find((child) => child.position)?.position?.start ?? node.position!.start;
      marker.position = { start: { ...start }, end: { ...start } };
      node.children!.unshift(marker);
    }
    const nested =
      sections &&
      !node.table &&
      !node.review &&
      !['blockquote', 'list', 'listItem', 'footnoteDefinition', 'table'].includes(node.type);
    node.children?.forEach((child) => visit(child, nested));
  };
  visit(root);
}

/** One document index supplies every TOC and caption list. */
export function documentNavigation(root: NativeNode, properties: Record<string, unknown>) {
  const headings: NativeNode[] = [],
    collections: NativeNode[] = [],
    targets: NativeNode[] = [];
  const hiddenValue = (value: string) =>
    !/^(?:no|n|false|f|off|0|none|null|disable|disabled|unset)$/i.test(value);
  const visit = (node: NativeNode, sections = true, hidden = false) => {
    if (literal.has(node.type)) return;
    const attributes = node.presentation?.attributes ?? {};
    if (attributes.hidden !== undefined) hidden = hiddenValue(attributes.hidden);
    if (node.collection) {
      if (node.collection.kind !== 'footnotes') collections.push(node);
      return;
    }
    if (node.outline) headings.push(node);
    if (node.documentTarget && !node.documentTarget.subfigure && !hidden) targets.push(node);
    const nested =
      sections &&
      !node.table &&
      !node.review &&
      !['blockquote', 'list', 'listItem', 'footnoteDefinition', 'table'].includes(node.type);
    const visibility: { depth: number; hidden: boolean }[] = [];
    for (const child of node.children ?? []) {
      if (nested && child.type === 'heading' && child.depth) {
        while (visibility.length && visibility.at(-1)!.depth >= child.depth) visibility.pop();
        const value = child.presentation?.attributes.hidden;
        visibility.push({
          depth: child.depth,
          hidden: value === undefined ? (visibility.at(-1)?.hidden ?? hidden) : hiddenValue(value),
        });
      }
      visit(child, nested, visibility.at(-1)?.hidden ?? hidden);
    }
  };
  visit(root);
  const allowedLevels = levels(properties.toc_levels);
  if (properties.toc_levels !== undefined && !allowedLevels)
    (root.diagnostics ??= []).push('Invalid toc_levels; using heading levels 1 through 6.');
  collections.forEach((node, index) => {
    const collection = node.collection!,
      ordered = collection.kind !== 'toc' || collection.ordered === true,
      list = element(ordered ? 'ol' : 'ul', []);
    if (collection.kind === 'toc') {
      const stack = [{ depth: 0, list }];
      for (const heading of headings) {
        if (
          heading.outline!.excluded ||
          !(collection.levels ?? allowedLevels ?? [1, 2, 3, 4, 5, 6]).includes(heading.depth!)
        )
          continue;
        while (stack.length > 1 && heading.depth! < stack.at(-1)!.depth) stack.pop();
        const current = stack.at(-1)!;
        if (heading.depth! > current.depth && current.list.children!.length) {
          const nested = element(ordered ? 'ol' : 'ul', []);
          current.list.children!.at(-1)!.children!.push(nested);
          stack.push({ depth: heading.depth!, list: nested });
        } else if (!current.list.children!.length) current.depth = heading.depth!;
        stack.at(-1)!.list.children!.push(
          element('li', [
            element('a', [text(heading.outline!.title)], {
              href: '#extended-markdown-heading-' + heading.outline!.index,
              'data-extended-markdown-heading-link': String(heading.outline!.index),
            }),
          ]),
        );
      }
    } else {
      for (const target of targets) {
        if (target.documentTarget!.kind !== collection.kind) continue;
        if (target.documentTarget!.caption === undefined) continue;
        list.children!.push(
          element('li', [
            element(
              'a',
              [
                text(
                  referenceLabel(target.documentTarget!, String) +
                    '. ' +
                    target.documentTarget!.caption!,
                ),
              ],
              {
                href: '#' + encodeURIComponent(target.documentTarget!.id),
                'data-extended-markdown-caption-link': target.documentTarget!.id,
              },
            ),
          ]),
        );
      }
    }
    node.type = 'paragraph';
    node.content = 'blocks';
    node.data = {
      hName: 'nav',
      hProperties: {
        ...node.data?.hProperties,
        className:
          collection.kind === 'toc' ? 'extended-markdown-toc' : `list list-of-${collection.kind}`,
        'data-extended-markdown-collection': String(index),
      },
    };
    const titleKey = ({ fig: 'lofTitle', tbl: 'lotTitle', lst: 'lolTitle' } as const)[
      collection.kind as 'fig' | 'tbl' | 'lst'
    ];
    const defaultTitle = (
      { fig: 'List of Figures', tbl: 'List of Tables', lst: 'List of Listings' } as const
    )[collection.kind as 'fig' | 'tbl' | 'lst'];
    const title =
      titleKey && typeof properties[titleKey] === 'string'
        ? String(properties[titleKey])
        : defaultTitle;
    const titleHeading = title && /^(#{1,6})\s+/.exec(title);
    node.children = [
      ...(title
        ? [
            element(titleHeading ? 'h' + titleHeading[1].length : 'h1', [
              text(titleHeading ? title.slice(titleHeading[0].length) : title),
            ]),
          ]
        : []),
      list,
    ];
    node.presentation = {
      ...node.presentation,
      feature: 'navigation',
      attributes: node.presentation?.attributes ?? {},
      hidden: node.presentation?.hidden ?? [],
    };
  });
}
