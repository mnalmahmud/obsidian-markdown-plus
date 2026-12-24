import { plainLabel } from '../../core/labels';
import type { NativeNode } from '../../core/syntax';
import type { SourcePoint } from '../../core/positions';

import {
  referenceParts,
  readReferenceOptions,
  alphabetic,
  referenceItem,
  referenceKind,
  referenceKinds,
  theoremKinds,
  type ReferenceKind,
} from '../../document/references';
import type { SyntaxFeature } from '../../document/feature';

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
function prepareListings(root: NativeNode): void {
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
function prepareFigures(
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
function enhanceReferences(
  root: NativeNode,
  bibliography: ReadonlySet<string> = new Set(),
  properties?: Record<string, unknown>,
) {
  const options = readReferenceOptions(properties);
  root.referenceOptions = options;
  let chapter: (number | string)[] = [];
  const targets = new Map<string, NativeNode | undefined>(),
    counters = Object.fromEntries(Object.keys(referenceKinds).map((kind) => [kind, 0])) as Record<
      ReferenceKind,
      number
    >;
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
      !node.theoremTitle &&
      !node.presentation?.attributes.className?.split(/\s+/).includes('unnumbered')
    ) {
      chapter = node.outline?.parts.slice(0, options.chaptersDepth) ?? [];
      if (options.chapters && node.depth <= options.chaptersDepth!)
        for (const kind of Object.keys(counters) as ReferenceKind[]) counters[kind] = 0;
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
    let id = node.presentation?.attributes.id ?? node.attributeId ?? node.div?.id;
    let kind = id && referenceKind(id);
    if (!id && node.type === 'math' && properties?.autoEqnLabels === true) {
      kind = 'eq';
      id = `extended-markdown-auto-eq-${node.position?.start.offset ?? targets.size}`;
    }
    if (
      !kind &&
      (node.figure || node.table) &&
      node.children?.some((child) => ['figcaption', 'caption'].includes(child.data?.hName ?? ''))
    ) {
      kind = node.figure ? 'fig' : 'tbl';
      id ??= `extended-markdown-auto-${kind}-${node.position?.start.offset ?? targets.size}`;
    }
    if (id && kind) {
      const compatible =
        kind === 'fig'
          ? !!node.figure || (node.presentation?.element === 'embed' && id !== owner)
          : kind === 'tbl'
            ? !!node.table || node.type === 'table'
            : kind === 'eq'
              ? node.type === 'math'
              : kind === 'sec'
                ? !!node.outline
                : kind in theoremKinds
                  ? !!node.div
                  : node.children?.[0]?.type === 'code';
      if (compatible) {
        const attributes = node.presentation?.attributes;
        const section = kind === 'sec' ? node.outline : undefined;
        let ordinal: number;
        if (section) ordinal = section.ordinal;
        else if (group?.documentTarget) ordinal = group.documentTarget.ordinal;
        else {
          ordinal =
            attributes?.number === undefined ? counters[kind] + 1 : Number(attributes.number);
          counters[kind] = ordinal;
        }
        if (!Number.isSafeInteger(ordinal)) {
          report(`Reference number exceeds the exact integer range: ${id}`);
        } else {
          const caption = node.children?.find(
            (child) =>
              child.theoremTitle || ['figcaption', 'caption'].includes(child.data?.hName ?? ''),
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
  const resolvedTargets = new Map(
    [...targets].flatMap(([id, node]) =>
      node?.documentTarget ? [[id, node.documentTarget] as const] : [],
    ),
  );
  const references = (node: NativeNode) => {
    const syntax = node.citation && { items: node.citation.items.map(referenceItem) };
    if (syntax?.items.some((item) => !!referenceKind(item.id))) {
      if (node.citation!.items.every((item) => bibliography.has(item.id) && !targets.has(item.id)))
        return;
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
function prepareSubfigures(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (literal.has(node.type)) return;
    node.children?.forEach(visit);
    const id = node.presentation?.attributes.id ?? node.attributeId ?? node.div?.id;
    if (!node.div || !id?.startsWith('fig:')) return;
    const nonContent = (child: NativeNode): boolean =>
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

/** A labelled Div such as `::: {#thm:line}`, or a `.proof`. Its first heading is its name. */
function prepareTheorems(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (literal.has(node.type)) return;
    node.children?.forEach(visit);
    if (!node.div) return;
    const id = node.presentation?.attributes.id ?? node.attributeId ?? node.div.id,
      kind = id && referenceKind(id);
    const name =
      kind && kind in theoremKinds
        ? referenceKinds[kind]
        : node.div.class?.split(/\s+/).includes('proof')
          ? 'Proof'
          : undefined;
    if (!name) return;
    const title: NativeNode = {
      type: 'paragraph',
      data: { hProperties: { 'data-extended-markdown-theorem-title': name } },
      children: [],
    };
    const heading = node.children?.find((child) => child.type !== 'comment');
    if (heading?.type !== 'heading') {
      (node.children ??= []).unshift(title);
      return;
    }
    heading.theoremTitle = true;
    // Obsidian drops properties of the heading itself, and its own attributes come first.
    const attributes = heading.children?.[0],
      owner =
        attributes?.data?.hProperties?.['data-extended-markdown-heading-attributes'] !== undefined
          ? attributes
          : heading;
    title.data!.hName = 'span';
    // Obsidian reads the heading's name from this range.
    const first = owner.children?.[0]?.position,
      last = owner.children?.at(-1)?.position ?? first;
    if (first && last) title.position = { start: first.start, end: last.end };
    title.children = owner.children;
    const text = title.children?.filter((child) => child.type === 'text').at(-1);
    if (text === title.children?.filter((child) => child.data?.hName !== 'span').at(-1) && text)
      text.value = text.value!.trimEnd();
    owner.children = [title];
  };
  visit(root);
}

export const references: SyntaxFeature = {
  name: 'references',
  group: (root, { inline }) => prepareFigures(root, inline),
  arrange: (root) => {
    prepareTheorems(root);
    prepareSubfigures(root);
    prepareListings(root);
  },
  resolve: (root, { citations, properties }) =>
    enhanceReferences(root, new Set(citations?.identifiers), properties),
};
