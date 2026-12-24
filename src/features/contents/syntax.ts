import type { NativeNode } from '../../core/syntax';
import type { SyntaxFeature } from '../../document/feature';
import type { SourcePoint } from '../../core/positions';
import { referenceLabel } from '../../document/references';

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
function collectionToken(eat: Eat, source: string, silent?: boolean) {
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

/** The title is shown above the list, so it is not also a tooltip. */
function withoutTitle(properties: Record<string, unknown> = {}): Record<string, unknown> {
  const { title: _title, ...rest } = properties,
    key = 'data-extended-markdown-self-attributes';
  if (typeof rest[key] === 'string') {
    const { title: _title, ...attributes } = JSON.parse(rest[key]) as Record<string, string>;
    rest[key] = JSON.stringify(attributes);
  }
  return rest;
}

/** One document index supplies every TOC and caption list. */
function documentNavigation(root: NativeNode, properties: Record<string, unknown>) {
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
      attributes = node.presentation?.attributes ?? {},
      ordered =
        collection.kind !== 'toc' || !!attributes.className?.split(/\s+/).includes('numbered'),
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
        ...withoutTitle(node.data?.hProperties),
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
      collection.kind === 'toc'
        ? attributes.title && '## ' + attributes.title
        : typeof properties[titleKey] === 'string'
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

export const contents: SyntaxFeature = {
  name: 'contents',
  blocks: { extendedCollection: { tokenize: collectionToken } },
  resolve: (root, { properties }) => documentNavigation(root, properties),
};
