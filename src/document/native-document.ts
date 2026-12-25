import { isNativeBlock } from '../core/native-blocks';
import type { NativeDocument, NativeNode } from '../core/syntax';
import type { CodeNotes, Markup, Metadata, Span, ProtectedRange } from '../core/types';
import { SourceText } from '../core/source';
import type { DocumentNode, DocumentStructure } from '../core/structure';
import { parseCitation } from './citations';
import { referenceItem } from './references';
import { authoredTarget } from './targets';

const sharedFields: ReadonlySet<string> = new Set([
  'title',
  'content',
  'identifier',
  'margin',
  'id',
  'heading',
  'depth',
  'ordinal',
  'occurrence',
  'ordered',
  'start',
  'numbering',
  'exampleList',
  'example',
  'generatedLabel',
  'documentTarget',
  'documentReference',
  'outline',
  'citation',
] as const satisfies readonly (keyof NativeNode & keyof DocumentNode)[]);
const noChildren: readonly DocumentNode[] = [];

/** Translate the native protocol once. Document consumers never inspect native rendering fields. */
export function documentStructure(
  source: string,
  syntax: Pick<NativeDocument, 'tree' | 'frontmatter'>,
  sourceTree = syntax.tree,
): DocumentStructure {
  const text = new SourceText(source),
    tree = syntax.tree;
  const point = (p: { line: number; column: number }) => text.offset(p);
  const span = (p: NonNullable<NativeNode['position']>) => ({
    from: point(p.start),
    to: point(p.end),
  });
  const targetMarkers = new Map<string, Span>();
  const referenceKeys = new Map<number, Span & { id: string }>();
  const locatorTerms = new Map<string, string>();
  const markup: Markup[] = [];
  const codeNotes: CodeNotes[] = [];
  const presented = new Set<string>();
  const collectMarkup = (node: NativeNode) => {
    if (node.documentTarget) {
      const marker = authoredTarget(source, node, span);
      if (marker) targetMarkers.set(node.documentTarget.id, marker);
    }
    const positionKey =
      node.presentation && node.position
        ? `${point(node.position.start)}:${point(node.position.end)}:${node.presentation.feature ?? 'attributes'}:${node.presentation.tag ?? ''}`
        : undefined;
    const duplicate = positionKey !== undefined && presented.has(positionKey);
    if (positionKey) presented.add(positionKey);
    const preview = isNativeBlock(node);
    const tableStart =
      node.table?.kind === 'pipe'
        ? (node.type === 'table'
            ? node.children?.[0]
            : node.children?.find((child) => child.data?.hName === 'thead')?.children?.[0]
          )?.position?.start
        : undefined;
    if (node.presentation && node.position && !duplicate)
      markup.push({
        collection: !!node.collection,
        codeLines: node.codeLines,
        documentReference: node.documentReference?.items,
        feature: node.presentation.feature ?? 'attributes',
        element: tableStart ? 'table' : node.presentation.element,
        ...(tableStart ? { tableStart: point(tableStart) } : {}),
        ...(node.table?.nativeCells ? { nativeTableCells: node.table.nativeCells } : {}),
        ...(node.documentTarget?.kind === 'eq' &&
        node.data?.hProperties?.['data-extended-markdown-equation-number']
          ? { editorEquation: node.documentTarget.id }
          : {}),
        tag: node.presentation.tag,
        text: node.presentation.text,
        exampleReference: node.exampleReference,
        from: point(node.position.start),
        to: point(node.position.end),
        ...(preview
          ? {
              kind: 'block' as const,
              preview: true as const,
              ...(node.editorCaption === 'after' ? { previewAfter: true } : {}),
            }
          : {
              kind:
                node.presentation.tag !== undefined ||
                node.presentation.text !== undefined ||
                node.data?.hName === 'span' ||
                [
                  'link',
                  'ilink',
                  'linkReference',
                  'image',
                  'imageReference',
                  'iembed',
                  'inlineCode',
                  'strong',
                  'emphasis',
                  'delete',
                ].includes(node.type)
                  ? ('inline' as const)
                  : ('block' as const),
              preview: false as const,
            }),
        attributes: node.presentation.attributes,
        hidden: node.presentation.hidden.map((p) => ({ from: point(p.start), to: point(p.end) })),
      });
    if (node.codeNotes && node.position) {
      const { lines, ...notes } = node.codeNotes,
        { from, to } = span(node.position),
        line = (index: number) => {
          const start = text.lines[index];
          return { start, value: source.slice(start, text.lines[index + 1] ?? source.length) };
        },
        fence = node.position.start.line - 1,
        first = fence + (/`{3}|~{3}/.test(line(fence).value) ? 1 : 0);
      codeNotes.push({
        ...notes,
        from,
        to,
        markers: lines.map(({ line: index, marker, numbers }) => {
          const { start, value } = line(first + index),
            from = start + value.lastIndexOf(marker);
          return { from, to: from + marker.length, numbers };
        }),
      });
    }
    if (['comment', 'html', 'code', 'inlineCode', 'math', 'inlineMath', 'yaml'].includes(node.type))
      return;
    if (node.div && node.position)
      markup.push({
        from: point(node.position.start),
        to: point(node.position.end),
        feature: 'containers',
        preview: true,
        kind: 'container',
        attributes: {
          ...node.presentation?.attributes,
          ...Object.fromEntries(
            Object.entries(node.data?.hProperties ?? {}).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string',
            ),
          ),
        },
        hidden: [],
      });
    node.children?.forEach(collectMarkup);
  };
  collectMarkup(tree);

  const protectedRanges: ProtectedRange[] = [];
  const literal = new Set([
    'code',
    'inlineCode',
    'html',
    'comment',
    'math',
    'inlineMath',
    'yaml',
    'ilink',
    'iembed',
    'image',
    'link',
    'linkReference',
    'definition',
  ]);
  const metadata = (attributes: Readonly<Record<string, string>> = {}): Metadata | undefined =>
    attributes.lang || attributes.dir
      ? {
          lang: attributes.lang,
          dir: ['ltr', 'rtl', 'auto'].includes(attributes.dir)
            ? (attributes.dir as Metadata['dir'])
            : undefined,
        }
      : undefined;
  const convert = (node: NativeNode): DocumentNode => {
    const range = node.position && {
      from: point(node.position.start),
      to: point(node.position.end),
    };
    if (range && literal.has(node.type)) protectedRanges.push({ ...range, kind: node.type });
    const fences = node.fences?.map((p) => ({ from: point(p.start), to: point(p.end) }));
    const value: {
      -readonly [Key in keyof DocumentNode]: DocumentNode[Key];
    } = {
      type: node.sourceType ?? node.type,
      children: node.children?.length ? node.children.map(convert) : noChildren,
    };
    if (range) value.range = range;
    if (node.position) {
      value.line = node.position.start.line;
      value.endLine = node.position.end.line;
    }
    const sourceFields = node as unknown as Record<string, unknown>;
    const fields = value as Record<string, unknown>;
    for (const key of Object.keys(node))
      if (sharedFields.has(key) && sourceFields[key] !== undefined) fields[key] = sourceFields[key];
    if (value.documentTarget) {
      const marker = targetMarkers.get(value.documentTarget.id);
      if (marker) value.documentTarget = { ...value.documentTarget, marker };
    }
    if (range && node.documentReference) {
      const keys: (Span & { id: string })[] = [];
      const raw = source.slice(range.from, range.to);
      const parsed = parseCitation(raw, locatorTerms, (id, offset) => {
        const from = range.from + offset;
        keys.push({ id: referenceItem({ id }).id, from, to: from + id.length });
      });
      const items = node.documentReference.items;
      if (
        parsed?.length === raw.length &&
        keys.length === items.length &&
        keys.every((key, index) => items[index].id === key.id)
      )
        for (const key of keys) referenceKeys.set(key.from, key);
    }
    if (node.value !== undefined) value.value = node.value;
    const attributes = metadata(node.presentation?.attributes);
    if (attributes) value.metadata = attributes;
    const key = node.identity?.node ?? node.data?.hProperties?.['data-extended-markdown-key'];
    if (typeof key === 'string') value.key = key;
    if (node.identity) value.index = node.identity.index;
    if (node.collection) value.collection = true;
    if (node.div && fences?.[0]) {
      value.div = { opening: fences[0], closing: fences[1], metadata: metadata(node.div) ?? {} };
    }
    return value;
  };
  const root = convert(sourceTree);
  return {
    source: { text: text.text, lines: text.lines },
    root,
    key: tree.identity?.document ?? '',
    frontmatter: syntax.frontmatter,
    referenceOptions: tree.referenceOptions,
    numberingEnd: tree.numberingEnd,
    diagnostics: tree.diagnostics ?? [],
    markup,
    ...(referenceKeys.size ? { crossReferenceKeys: [...referenceKeys.values()] } : {}),
    ...(codeNotes.length ? { codeNotes } : {}),
    protectedRanges,
  };
}
