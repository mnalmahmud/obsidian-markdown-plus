import { plainLabel } from '../../core/labels';
import type { NativeNode } from '../../core/syntax';
import type { FeatureFlags } from '../../core/features';
import type { SourcePoint } from '../../core/positions';
import type { CitationSyntax } from '../citations/syntax';

import { referenceParts, readReferenceOptions, alphabetic } from './format';
export { referenceKinds } from './format';
export type { ReferenceKind } from './format';

export const referenceKind = (id: string) =>
  /^(fig|tbl|eq|lst|sec):.+/.exec(id)?.[1] as import('./format').ReferenceKind | undefined;
export const isDocumentReference = (syntax: CitationSyntax) =>
  syntax.items.some((item) => !!referenceKind(item.id));
const literal = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment', 'yaml']);

function captionAfter(
  parent: NativeNode,
  caption: NativeNode,
  feature: 'figures' | 'crossReferences',
) {
  if (!parent.position) return caption;
  return {
    ...caption,
    position: { start: { ...parent.position.start }, end: { ...parent.position.end } },
    editorCaption: 'after' as const,
    presentation: { feature, tag: 'div', attributes: {}, hidden: [] },
  };
}

/** The caption attribute belongs to an explicitly labelled pandoc-crossref listing. */
export function prepareListings(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    const attributes = node.presentation?.attributes;
    if (
      node.children?.[0]?.type === 'code' &&
      attributes?.id?.startsWith('lst:') &&
      attributes.caption?.trim()
    ) {
      node.listing = true;
      node.data = {
        ...node.data,
        hName: 'figure',
        hProperties: { ...node.data?.hProperties, className: 'extended-markdown-listing' },
      };
      node.presentation!.feature = 'crossReferences';
      node.children.push(
        captionAfter(
          node,
          {
            type: 'paragraph',
            data: { hName: 'figcaption' },
            children: [{ type: 'text', value: attributes.caption }],
          },
          'crossReferences',
        ),
      );
    }
    if (!literal.has(node.type)) node.children?.forEach(visit);
  };
  visit(root);
}

/** Figure captions delegate to the native inline parser before attributes and citations resolve. */
export function prepareFigures(
  root: NativeNode,
  inline: (source: string, point: SourcePoint) => NativeNode[],
) {
  const visit = (node: NativeNode) => {
    if (node.type === 'paragraph' && !node.data?.hName) {
      const children = (node.children ?? []).filter(
        (child) => child.type !== 'text' || /[^ \t\r\n]/.test(child.value ?? ''),
      );
      const image = ['image', 'imageReference'].includes(children[0]?.type)
        ? children[0]
        : undefined;
      if (
        image?.alt &&
        children.every((child) => child === image || child.type === 'extendedAttributes')
      ) {
        node.figure = true;
        node.data = { hName: 'figure' };
        node.presentation = { feature: 'figures', attributes: {}, hidden: [] };
        const start = image.position!.start;
        node.children!.push(
          captionAfter(
            node,
            {
              type: 'paragraph',
              data: { hName: 'figcaption' },
              children: inline(image.alt, {
                ...start,
                column: start.column + 2,
                offset: start.offset + 2,
              }),
            },
            'figures',
          ),
        );
      }
    }
    if (!literal.has(node.type)) node.children?.forEach(visit);
  };
  visit(root);
}

/** Native elements, the shared attribute engine, and one document-wide reference sequence per kind. */
export function enhanceReferences(
  root: NativeNode,
  flags: FeatureFlags,
  bibliography: ReadonlySet<string> = new Set(),
  properties?: Record<string, unknown>,
) {
  const options = readReferenceOptions(properties);
  root.referenceOptions = options;
  let chapter: (number | string)[] = [];
  const targets = new Map<string, NativeNode | undefined>(),
    counters = { fig: 0, tbl: 0, eq: 0, lst: 0 };
  const report = (message: string) => (root.diagnostics ??= []).push(message);
  const visit = (
    node: NativeNode,
    owner?: string,
    group?: NativeNode,
    panel?: number,
    sections = true,
  ) => {
    if (
      sections &&
      node.type === 'heading' &&
      node.depth &&
      !node.presentation?.attributes.className?.split(/\s+/).includes('unnumbered')
    ) {
      chapter = node.outline?.parts.slice(0, options.chaptersDepth) ?? [];
      if (options.chapters && node.depth <= options.chaptersDepth!)
        for (const kind of Object.keys(counters) as (keyof typeof counters)[]) counters[kind] = 0;
    }
    if (node.figure) {
      const marker = node.children?.find((child) => child.presentation?.element === 'embed');
      node.attributeId = marker?.attributeId;
      if (node.presentation)
        node.presentation.attributes = {
          ...node.presentation.attributes,
          ...marker?.presentation?.attributes,
        };
    }
    if (flags.codeLines && node.children?.[0]?.type === 'code') {
      const classes = node.presentation?.attributes.className?.split(/\s+/) ?? [];
      if (classes.includes('numberLines') || classes.includes('number-lines')) {
        node.codeLines = {
          start: Number(node.presentation?.attributes.startFrom ?? 1),
          count: (node.children[0].value ?? '').split('\n').length,
          anchors: classes.includes('lineAnchors') || classes.includes('line-anchors'),
        };
      }
      if (node.codeLines) {
        node.data ??= {};
        node.data.hProperties = {
          ...node.data.hProperties,
          'data-extended-markdown-code-lines': JSON.stringify(node.codeLines),
        };
      }
    }
    let id = node.presentation?.attributes.id ?? node.attributeId ?? node.div?.id;
    let kind = id && referenceKind(id);
    if (!id && node.type === 'math' && properties?.autoEqnLabels === true) {
      kind = 'eq';
      id = `extended-markdown-auto-eq-${node.position?.start.offset ?? targets.size}`;
    }
    if (
      !kind &&
      flags.navigation &&
      (node.figure || node.table) &&
      node.children?.some((child) => ['figcaption', 'caption'].includes(child.data?.hName ?? ''))
    ) {
      kind = node.figure ? 'fig' : 'tbl';
      id ??= `extended-markdown-auto-${kind}-${node.position?.start.offset ?? targets.size}`;
    }
    if (flags.crossReferences && id && kind) {
      const compatible =
        kind === 'fig'
          ? !!node.figure || (node.presentation?.element === 'embed' && id !== owner)
          : kind === 'tbl'
            ? !!node.table || node.type === 'table'
            : kind === 'eq'
              ? node.type === 'math'
              : kind === 'sec'
                ? !!node.outline
                : node.children?.[0]?.type === 'code';
      if (compatible) {
        const attributes = node.presentation?.attributes;
        const section = kind === 'sec' ? node.outline : undefined;
        let ordinal: number;
        if (section) ordinal = section.ordinal;
        else if (group?.documentTarget) ordinal = group.documentTarget.ordinal;
        else {
          const sequence = kind as keyof typeof counters;
          ordinal =
            attributes?.number === undefined ? counters[sequence] + 1 : Number(attributes.number);
          counters[sequence] = ordinal;
        }
        if (!Number.isSafeInteger(ordinal)) {
          report(`Reference number exceeds the exact integer range: ${id}`);
        } else {
          const caption = node.children?.find((child) =>
            ['figcaption', 'caption'].includes(child.data?.hName ?? ''),
          );
          node.documentTarget = {
            ...(caption ? { caption: plainLabel(caption) } : {}),
            id,
            kind,
            ordinal,
            ...(attributes?.label !== undefined
              ? { label: attributes.label }
              : section?.unnumbered
                ? { label: section.title }
                : {}),
            ...(section
              ? { chapter: section.unnumbered ? [] : section.parts.slice(0, -1) }
              : group?.documentTarget?.chapter
                ? { chapter: group.documentTarget.chapter }
                : options.chapters
                  ? { chapter: [...chapter] }
                  : {}),
            ...(panel ? { subfigure: panel } : {}),
          };
          const marker = section
            ? node.children?.find(
                (child) =>
                  child.data?.hProperties?.['data-extended-markdown-heading-target'] !== undefined,
              )
            : node;
          marker!.data ??= {};
          if (kind === 'eq' && !/\\tag\*?\s*\{/.test(node.value ?? '')) {
            node.presentation ??= { feature: 'crossReferences', attributes: {}, hidden: [] };
            marker!.data.hProperties = {
              ...marker!.data.hProperties,
              'data-extended-markdown-equation-number': 'true',
            };
          }
          marker!.data.hProperties = {
            ...marker!.data.hProperties,
            'data-extended-markdown-reference-target': id,
          };
          if (targets.has(id)) {
            const previous = targets.get(id);
            if (previous) {
              delete previous.documentTarget;
              const oldMarker = previous.outline
                ? previous.children?.find(
                    (child) =>
                      child.data?.hProperties?.['data-extended-markdown-heading-target'] !==
                      undefined,
                  )
                : previous;
              delete oldMarker!.data!.hProperties!['data-extended-markdown-reference-target'];
            }
            delete node.documentTarget;
            delete marker!.data.hProperties!['data-extended-markdown-reference-target'];
            targets.set(id, undefined);
            report(`Duplicate document reference: ${id}`);
          } else targets.set(id, node);
        }
      }
    }
    let panelIndex = 0;
    if (!literal.has(node.type))
      node.children?.forEach((child) =>
        visit(
          child,
          node.figure ? id : owner,
          node.subfigures ? node : group,
          node.subfigures && child.figure ? ++panelIndex : panel,
          sections &&
            !node.table &&
            !node.review &&
            !['blockquote', 'list', 'listItem', 'footnoteDefinition', 'table'].includes(node.type),
        ),
      );
  };
  visit(root);
  if (!flags.crossReferences) return;
  const resolvedTargets = new Map(
    [...targets].flatMap(([id, node]) =>
      node?.documentTarget ? [[id, node.documentTarget] as const] : [],
    ),
  );
  const references = (node: NativeNode) => {
    if (node.citation && isDocumentReference(node.citation)) {
      if (node.citation.items.every((item) => bibliography.has(item.id) && !targets.has(item.id)))
        return;
      const syntax = node.citation;
      // Cross-reference clusters are separate from CSL bibliography clusters.
      if (!syntax.items.every((item) => !!referenceKind(item.id))) {
        report('A cluster mixes bibliography and document references; source is preserved.');
        delete node.citation;
        delete node.formatCitation;
        return;
      }
      const found = syntax.items.map((item) => targets.get(item.id));
      if (found.some((target) => !target)) {
        report(
          `Unresolved document reference: ${syntax.items
            .filter((_, i) => !found[i])
            .map((item) => item.id)
            .join(', ')}`,
        );
        node.documentReference = { items: syntax.items };
        node.data = {
          hName: 'a',
          hProperties: { 'data-extended-markdown-reference': JSON.stringify(syntax.items) },
        };
        delete node.citation;
        delete node.formatCitation;
        return;
      }
      const parts = referenceParts(syntax.items, resolvedTargets, options, (_target, value) =>
        String(value),
      );
      const text = parts.map((part) => part.separator + part.text).join('');
      node.documentReference = { items: syntax.items };
      delete node.citation;
      delete node.formatCitation;
      node.data = {
        hName: 'span',
        hProperties: { 'data-extended-markdown-reference-cluster': JSON.stringify(syntax.items) },
      };
      node.children = parts.flatMap((part) => [
        ...(part.separator ? [{ type: 'text', value: part.separator }] : []),
        {
          type: 'paragraph',
          data: {
            hName: 'a',
            hProperties: {
              href: '#' + encodeURIComponent(part.id),
              'data-extended-markdown-reference': JSON.stringify([{ id: part.id }]),
            },
          },
          children: [{ type: 'text', value: part.text }],
        } as NativeNode,
      ]);
      node.presentation = { feature: 'crossReferences', text, attributes: {}, hidden: [] };
    } else if (!literal.has(node.type)) node.children?.forEach(references);
  };
  references(root);
}

/** A figure-labelled Div owns its panels and trailing caption, following pandoc-crossref. */
export function prepareSubfigures(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (literal.has(node.type)) return;
    node.children?.forEach(visit);
    const id = node.presentation?.attributes.id ?? node.attributeId ?? node.div?.id;
    if (!node.div || !id?.startsWith('fig:')) return;
    const nonContent = (child: NativeNode): boolean =>
      !!child.attributeDefinition ||
      child.type === 'comment' ||
      (child.type === 'paragraph' && !!child.children?.every(nonContent));
    const children = (node.children ?? []).filter((child) => !nonContent(child));
    if (
      children.length < 2 ||
      !children.slice(0, -1).every((child) => child.figure && !child.subfigures)
    )
      return;
    const caption = children.at(-1)!;
    if (caption.type !== 'paragraph' || caption.figure || caption.data?.hName) return;
    caption.data = { ...caption.data, hName: 'figcaption' };
    children.slice(0, -1).forEach((panel, index) => {
      const caption = panel.children?.find((child) => child.data?.hName === 'figcaption');
      caption?.children?.unshift({
        type: 'text',
        generatedLabel: true,
        value: '(' + alphabetic(index + 1) + ') ',
      });
    });
    node.figure = true;
    node.subfigures = true;
    node.data = {
      ...node.data,
      hName: 'figure',
      hProperties: { ...node.data?.hProperties, className: 'extended-markdown-subfigures' },
    };
    node.presentation = {
      ...node.presentation,
      feature: 'figures',
      attributes: node.presentation?.attributes ?? {},
      hidden: node.presentation?.hidden ?? [],
    };
  };
  visit(root);
}
