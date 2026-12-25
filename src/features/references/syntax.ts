import { plainLabel } from '../../core/labels';
import type { NativeNode } from '../../core/syntax';
import type { NumberingState } from '../../core/types';
import { advancePoint, type SourcePoint } from '../../core/positions';
import { parseAttributes } from '../../document/attributes';

import {
  referenceParts,
  readReferenceOptions,
  alphabetic,
  blockLabelKind,
  referenceItem,
  referenceLabel,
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

const labelKind = (node: NativeNode) => {
  if (node.blockLabel) return blockLabelKind(node.blockLabel);
  const id = node.presentation?.attributes.id ?? node.attributeId ?? node.div?.id;
  return id ? referenceKind(id) : undefined;
};
/** The page shows the number of the labelled block in front of this element's text. */
const numbered = (id: string) => ({ 'data-extended-markdown-caption-label': id });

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

const length = String.raw`(?:\d+(?:\.\d+)?|\.\d+)(?:%|px|rem|em|ch|ex|[sld]?v[wh]|vmin|vmax)?`;
const imageSize = new RegExp(String.raw`(?:^|\|)\s*${length}(?:x${length})?\s*$`);
const captionLine: Partial<Record<ReferenceKind, RegExp>> = {
  fig: /^Figure:[ \t]+/,
  lst: /^Listing:[ \t]+/,
};

/** An image or embed that is alone in its paragraph, apart from its label and attributes. */
function loneEmbed(node: NativeNode) {
  if (node.type !== 'paragraph' || node.data?.hName) return;
  const [embed, ...rest] = (node.children ?? []).filter(
    (child) =>
      child.type !== 'break' && (child.type !== 'text' || /[^ \t\r\n]/.test(child.value ?? '')),
  );
  if (
    ['image', 'imageReference', 'iembed'].includes(embed?.type) &&
    rest.every((child) => ['extendedAttributes', 'blockid'].includes(child.type))
  )
    return { embed, rest };
}
/** The text that captions an embed: `![text](a.png)` or `![[a.png|text]]`, without a size. */
function embedCaption(embed: NativeNode) {
  const { start, end } = embed.position!;
  if (embed.type !== 'iembed')
    return { text: (embed.alt ?? '').replace(imageSize, ''), point: advancePoint(start, '![') };
  const opening = `![[${embed.href}`;
  const plain = end.offset - start.offset === opening.length + 2;
  return {
    text: plain ? '' : (embed.title ?? '').replace(imageSize, ''),
    point: advancePoint(start, opening + '|'),
  };
}
const isCode = (node: NativeNode) =>
  node.type === 'code' || (node.data?.hName === 'div' && node.children?.[0]?.type === 'code');
const isTable = (node: NativeNode) => node.type === 'table' || !!node.table;

function acceptsLabel(node: NativeNode, kind: ReferenceKind): boolean {
  if (kind === 'fig')
    return (
      !!loneEmbed(node) ||
      isCode(node) ||
      isTable(node) ||
      !!node.div ||
      ['math', 'blockquote', 'html'].includes(node.type)
    );
  if (kind === 'tbl') return isTable(node);
  if (kind === 'lst') return isCode(node);
  if (kind === 'eq') return node.type === 'math';
  return !!node.div || node.type === 'blockquote';
}

/**
 * Number the blocks that have a label, and give every figure its caption.
 * shortcut: `![[Note#^tbl-x]]` shows no number when the ID is on its own line, because Obsidian
 * renders only the block. Take the label from the note's targets if people embed such blocks.
 */
function prepareFigures(
  root: NativeNode,
  inline: (source: string, point: SourcePoint) => NativeNode[],
) {
  const caption = (children: NativeNode[], label?: string): NativeNode => ({
    type: 'paragraph',
    data: { hName: 'figcaption', ...(label ? { hProperties: numbered(label) } : {}) },
    children,
  });
  /** `Figure: text` beside a block. It becomes the caption only when the block has a label. */
  const written = (node: NativeNode | undefined, beside: NativeNode) => {
    const text = node?.type === 'paragraph' && !node.data?.hName ? node.children?.[0] : undefined;
    if (text?.type !== 'text' || !node!.position || !beside.position) return;
    const [first, second] =
      node!.position.start.line < beside.position.start.line ? [node!, beside] : [beside, node!];
    if (second.position!.start.line - first.position!.end.line > 2) return;
    for (const [kind, prefix] of Object.entries(captionLine)) {
      const match = prefix.exec(text.value ?? '')?.[0];
      if (match) return { node: node!, text, kind, prefix: match };
    }
  };
  const idIn = (node?: NativeNode) =>
    (node?.type === 'blockid' ? node : node?.children?.find((child) => child.type === 'blockid'))
      ?.id;
  const visit = (parent: NativeNode) => {
    if (literal.has(parent.type) || !parent.children) return;
    parent.children.forEach(visit);
    const children = parent.children;
    for (let at = 0; at < children.length; at++) {
      const node = children[at],
        media = loneEmbed(node),
        next = children[at + 1];
      if (node.type === 'blockid' || !node.position) continue;
      const line = written(next, node) ?? written(children[at - 1], node);
      const own = node.table ? idIn(node.children?.[0]) : media && idIn(node);
      const label =
        own ??
        (next?.type === 'blockid' ? next.id : undefined) ??
        idIn(line?.node) ??
        (line?.node === next && children[at + 2]?.type === 'blockid'
          ? children[at + 2].id
          : undefined);
      const kind = label ? blockLabelKind(label) : undefined;
      if (label && kind && acceptsLabel(node, kind)) {
        const tableCaption = node.table && node.children?.find((child) => child.caption);
        if (tableCaption || node.div || !['fig', 'tbl', 'lst'].includes(kind)) {
          node.blockLabel = label;
          if (tableCaption)
            tableCaption.data = {
              ...tableCaption.data,
              hProperties: { ...tableCaption.data?.hProperties, ...numbered(label) },
            };
          continue;
        }
        const figure: NativeNode = media
          ? node
          : { type: 'paragraph', content: 'blocks', position: node.position, children: [node] };
        figure.blockLabel = label;
        figure.figure = true;
        figure.data = { hName: 'figure' };
        figure.presentation = { feature: 'figures', attributes: {}, hidden: [] };
        const { text, point } = media ? embedCaption(media.embed) : { text: '', point: undefined };
        if (!text && line?.kind === kind) {
          const first = line.text,
            before = line.node !== next;
          Object.assign(line.node, caption(line.node.children!, label), {
            editorCaption: 'replace',
            presentation: { feature: 'figures', attributes: {}, hidden: [] },
          });
          first.value = first.value!.slice(line.prefix.length);
          if (first.position)
            first.position = {
              ...first.position,
              start: advancePoint(first.position.start, line.prefix),
            };
          figure.position = {
            start: (before ? line.node : node).position!.start,
            end: (before ? node : line.node).position!.end,
          };
          figure.children = before
            ? [line.node, ...(media ? node.children! : [node])]
            : [...figure.children!, line.node];
          children.splice(before ? at - 1 : at, 2, figure);
          if (before) at--;
        } else {
          const attribute = node.attributeSources?.map(
            (source) => parseAttributes(source)?.caption,
          );
          const words = attribute?.find(Boolean);
          figure.children!.push(
            captionAfter(
              figure,
              caption(
                text ? inline(text, point!) : words ? [{ type: 'text', value: words }] : [],
                label,
              ),
              'figures',
            ),
          );
          children[at] = figure;
        }
        continue;
      }
      if (!media || media.rest.some((child) => child.type === 'blockid')) continue;
      const { text, point } = embedCaption(media.embed);
      // The alias of `![[a.png|text]]` is a caption only when the image has a figure label.
      if (
        !text ||
        (media.embed.type === 'iembed' &&
          !media.rest.some((child) => parseAttributes(child.value!)?.id?.startsWith('fig:')))
      )
        continue;
      node.figure = true;
      node.data = { hName: 'figure' };
      node.presentation = { feature: 'figures', attributes: {}, hidden: [] };
      node.children!.push(captionAfter(node, caption(inline(text, point)), 'figures'));
    }
  };
  visit(root);
}

/** Native elements, the shared attribute engine, and one document-wide reference sequence per kind. */
function enhanceReferences(
  root: NativeNode,
  bibliography: ReadonlySet<string> = new Set(),
  properties?: Record<string, unknown>,
  previous?: NumberingState,
) {
  const options = readReferenceOptions(properties);
  root.referenceOptions = options;
  let chapter = previous?.chapter ?? [];
  const targets = new Map<string, NativeNode | undefined>(),
    counters = {
      ...Object.fromEntries(Object.keys(referenceKinds).map((kind) => [kind, 0])),
      ...previous?.targets,
    } as Record<ReferenceKind, number>;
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
    let id =
      node.blockLabel ?? node.presentation?.attributes.id ?? node.attributeId ?? node.div?.id;
    let kind = labelKind(node);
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
        !!node.blockLabel ||
        (kind === 'fig'
          ? !!node.figure || (node.presentation?.element === 'embed' && id !== owner)
          : kind === 'tbl'
            ? !!node.table || node.type === 'table'
            : kind === 'eq'
              ? node.type === 'math'
              : kind === 'sec'
                ? !!node.outline
                : kind in theoremKinds
                  ? !!node.div
                  : node.children?.[0]?.type === 'code');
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
            ...(caption && (!node.blockLabel || plainLabel(caption).trim())
              ? { caption: plainLabel(caption).trim() }
              : {}),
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
          // The editor draws a caption again when its number changes.
          if (node.blockLabel && caption?.presentation)
            caption.presentation.attributes = {
              number: referenceLabel(node.documentTarget, String),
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
  Object.assign(root.numberingEnd!, { chapter, targets: counters });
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

/** A figure-labelled Div owns its content and its last paragraph, which is the caption. */
function prepareSubfigures(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (literal.has(node.type)) return;
    node.children?.forEach(visit);
    if (!node.div || labelKind(node) !== 'fig') return;
    const nonContent = (child: NativeNode): boolean =>
      child.type === 'comment' ||
      (child.type === 'paragraph' && !!child.children?.every(nonContent));
    const children = (node.children ?? []).filter((child) => !nonContent(child));
    const last = children.at(-1);
    let caption =
      children.length > 1 && last?.type === 'paragraph' && !last.figure && !last.data?.hName
        ? last
        : undefined;
    if (!caption) {
      if (!node.blockLabel || !children.length) return;
      caption = { type: 'paragraph', children: [] };
      node.children!.push(caption);
      children.push(caption);
    }
    caption.data = {
      hName: 'figcaption',
      ...(node.blockLabel ? { hProperties: numbered(node.blockLabel) } : {}),
    };
    node.figure = true;
    node.data = { ...node.data, hName: 'figure' };
    node.presentation = {
      ...node.presentation,
      feature: 'figures',
      attributes: node.presentation?.attributes ?? {},
      hidden: node.presentation?.hidden ?? [],
    };
    const panels = children.slice(0, -1);
    // Panels are lettered. Any other content is one figure.
    if (!panels.every((child) => child.figure && !child.subfigures)) return;
    panels.forEach((panel, index) => {
      const caption = panel.children?.find((child) => child.data?.hName === 'figcaption');
      caption?.children?.unshift({
        type: 'text',
        generatedLabel: true,
        value: '(' + alphabetic(index + 1) + ') ',
      });
    });
    node.subfigures = true;
    node.data.hProperties = {
      ...node.data.hProperties,
      className: 'extended-markdown-subfigures',
    };
  };
  visit(root);
}

/** A labelled Div such as `::: {#thm:line}`, or a `.proof`. Its first heading is its name. */
function prepareTheorems(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (literal.has(node.type)) return;
    node.children?.forEach(visit);
    const kind = labelKind(node);
    if (node.type === 'blockquote' && node.blockLabel && kind && kind in theoremKinds) {
      // Obsidian uses a paragraph on the first line as the title, and the callout type without one.
      const { start } = node.position!,
        first = node.children?.[0],
        titled = first?.type === 'paragraph' && first.position?.start.line === start.line,
        title = titled ? first : { type: 'paragraph', position: { start, end: start } },
        line = title.children?.findIndex((child) => child.type === 'break') ?? -1,
        words = title.children?.splice(0, line < 0 ? title.children.length : line) ?? [];
      (title.children ??= []).unshift({
        type: 'paragraph',
        data: { hName: 'span', hProperties: numbered(node.blockLabel) },
        position: title.position,
        children: words,
      });
      if (!titled) (node.children ??= []).unshift(title);
    }
    if (!node.div) return;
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
  resolve: (root, { citations, properties, previous }) =>
    enhanceReferences(root, new Set(citations?.identifiers), properties, previous),
};
