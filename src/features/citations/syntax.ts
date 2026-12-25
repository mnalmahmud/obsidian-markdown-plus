import { citationAffixes } from './affixes';
import type { SourcePoint } from '../../core/positions';
import { literal, type NativeNode } from '../../core/syntax';
import {
  parseCitation,
  type CitationEnvironment,
  type LocatorTerms,
} from '../../document/citations';
import { 'en-US' as terms } from '../../generated/citation-terms.json';
import type { SyntaxFeature } from '../../document/feature';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): SourcePoint };
const english: LocatorTerms = new Map(Object.entries(terms));
function citationToken(
  this: Parameters<typeof citationAffixes>[0],
  eat: Eat,
  source: string,
  silent?: boolean,
) {
  const parsed = parseCitation(source, english);
  if (!parsed) return;
  if (silent) return true;
  return eat(source.slice(0, parsed.length))({
    type: 'paragraph',
    data: { hName: 'span' },
    formatCitation: citationAffixes(this, source.slice(0, parsed.length), eat.now()),
    citation: { ...parsed, raw: source.slice(0, parsed.length), index: 0 },
    children: [{ type: 'text', value: source.slice(0, parsed.length) }],
  });
}
const opening = /[[@]/g;
citationToken.locator = (source: string, from: number) => {
  opening.lastIndex = from;
  for (let match = opening.exec(source); match; match = opening.exec(source)) {
    const { index } = match;
    if (match[0] === '[') {
      if (!['[', '^'].includes(source[index + 1])) return index;
      continue;
    }
    // `-@key` leaves out the author.
    for (const at of index > from && source[index - 1] === '-' ? [index - 1, index] : [index])
      if (at === 0 || !/[\p{L}\p{N}_/@]/u.test(source[at - 1])) return at;
  }
  return -1;
};
citationToken.notInLink = true;
function prepareCitations(root: NativeNode, environment?: CitationEnvironment) {
  let index = 0;
  const identifiers = new Set(environment?.identifiers ?? []);
  const labels = environment ? new Map(Object.entries(environment.terms)) : english;
  const visit = (node: NativeNode, withinNote = false) => {
    if (node.citation) {
      const parsed = parseCitation(node.citation.raw, labels)!;
      const fallback = node.formatCitation?.(parsed);
      delete node.formatCitation;
      node.citation = {
        ...parsed,
        ...(fallback ? { unsupported: true } : {}),
        raw: node.citation.raw,
        index: index++,
        withinNote,
      };
      const span: NativeNode = {
        type: 'paragraph',
        data: {
          hName: 'span',
          hProperties: {
            'data-markdown-plus-citation': String(node.citation.index),
            'data-markdown-plus-length': String(root.position?.end.offset ?? 0),
          },
        },
        children: [{ type: 'text', value: node.citation.raw }],
      };
      if (fallback) {
        node.data = span.data;
        node.children = fallback;
        (root.diagnostics ??= []).push(
          'A citation affix contains Markdown outside CSL rich text; native rendering is preserved.',
        );
        return;
      }
      if (
        environment?.noteStyle &&
        !withinNote &&
        parsed.items.every((item) => identifiers.has(item.id))
      ) {
        node.type = 'footnote';
        delete node.data;
        node.children = [{ type: 'paragraph', children: [span] }];
      } else {
        node.data = span.data;
        node.children = span.children;
      }
      return;
    }
    if (!literal.has(node.type))
      node.children?.forEach((child) =>
        visit(child, withinNote || node.type === 'footnote' || node.type === 'footnoteDefinition'),
      );
  };
  visit(root);
  return !!environment && !!(index || environment.includeUncited);
}

/** Attribute definitions resolve before the bibliography's semantic placement is selected. */
function placeBibliography(root: NativeNode) {
  let placement: NativeNode | undefined;
  const find = (node: NativeNode) => {
    if (node.div && (node.div.id === 'refs' || node.data?.hProperties?.id === 'refs'))
      placement = node;
    else node.children?.forEach(find);
  };
  find(root);
  if (placement)
    placement.data = {
      ...placement.data,
      hProperties: {
        ...placement.data?.hProperties,
        id: 'refs',
        'data-markdown-plus-bibliography': 'true',
      },
    };
  else
    root.children?.push({
      type: 'paragraph',
      position: root.position
        ? { start: { ...root.position.end }, end: { ...root.position.end } }
        : undefined,
      data: {
        hName: 'div',
        hProperties: { id: 'refs', 'data-markdown-plus-bibliography': 'true' },
      },
      children: [],
    });
}

export const citations: SyntaxFeature = {
  name: 'citations',
  inlines: { extendedCitation: citationToken },
  yieldsToLinks: true,
  resolve: (root, context) => {
    if (prepareCitations(root, context.citations)) placeBibliography(root);
  },
};
