import { isNativeBlock } from './native-blocks';
import type { NativeDocument, NativeNode } from './syntax';
import type { Markup, Metadata, Span, ProtectedRange } from './types';
import { SourceText } from '../document/source';
import type { DocumentNode, DocumentStructure } from '../document/structure';
import { parseCitation } from '../features/citations/syntax';
import { authoredTarget } from '../features/references/source';

const sharedFields: ReadonlySet<string> = new Set([
  'title',
  'content',
  'identifier',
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
  'substitution',
  'attributeDefinition',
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
  const markup: Markup[] = [],
    attributeDefinitions: Span[] = [],
    glossaryDefinitions: (Span & { key: string; term: string })[] = [];
  const presented = new Set<string>(),
    previews: NativeNode[] = [];
  const collectMarkup = (node: NativeNode) => {
    if (node.documentTarget) {
      const marker = authoredTarget(source, node, span);
      if (marker) targetMarkers.set(node.documentTarget.id, marker);
    }
    if (node.previewNode) previews.push(node.previewNode);
    const positionKey =
      node.presentation && node.position
        ? `${point(node.position.start)}:${point(node.position.end)}:${node.presentation.feature ?? 'attributes'}:${node.presentation.tag ?? ''}`
        : undefined;
    const duplicate = positionKey !== undefined && presented.has(positionKey);
    if (positionKey) presented.add(positionKey);
    if (
      (node.glossary?.definition || node.glossary?.inline) &&
      node.glossary.key !== undefined &&
      node.position
    )
      glossaryDefinitions.push({
        key: node.glossary.key,
        term: node.glossary.term,
        from: point(node.position.start),
        to: point(node.position.end),
      });
    if (node.attributeDefinition && node.position)
      attributeDefinitions.push({ from: point(node.position.start), to: point(node.position.end) });
    const preview = isNativeBlock(node);
    const tableStart =
      node.table?.kind === 'pipe' && !node.table.sectioned
        ? (node.type === 'table'
            ? node.children?.[0]
            : node.children?.find((child) => child.data?.hName === 'thead')?.children?.[0]
          )?.position?.start
        : undefined;
    const tableLine = Number(node.data?.hProperties?.['data-extended-markdown-table-line']);
    const pipeTable: Markup['pipeTable'] =
      node.table?.kind === 'pipe' && node.table.columns > 0 && Number.isInteger(tableLine)
        ? {
            line: tableLine,
            columns: node.table.columns,
            groups: (node.children ?? []).flatMap((group) => {
              const kind = group.data?.hName;
              if (kind !== 'thead' && kind !== 'tbody' && kind !== 'tfoot') return [];
              return [
                {
                  kind,
                  boundary: group.position?.start.line,
                  rows: (group.children ?? []).flatMap((row) => {
                    if (!row.position) return [];
                    const { line, column } = row.position.start;
                    return [{ line, column }];
                  }),
                },
              ];
            }),
          }
        : undefined;

    if (node.presentation && node.position && !duplicate)
      markup.push({
        glossaryReference: node.glossary?.target,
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
        ...(pipeTable ? { pipeTable } : {}),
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
  for (const preview of previews) collectMarkup(preview);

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
      type: node.glossary?.definition
        ? 'glossaryDefinition'
        : node.glossary
          ? 'glossaryReference'
          : (node.sourceType ?? node.type),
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
        keys.push({ id, from, to: from + id.length });
      });
      const items = node.documentReference.items;
      if (
        parsed?.length === raw.length &&
        keys.length === items.length &&
        keys.every((key, index) => items[index].id === key.id)
      )
        for (const key of keys) referenceKeys.set(key.from, key);
    }
    const label = node.glossary && !node.glossary.definition ? node.glossary.term : node.value;
    if (label !== undefined) value.value = label;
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
    diagnostics: tree.diagnostics ?? [],
    markup,
    ...(referenceKeys.size ? { crossReferenceKeys: [...referenceKeys.values()] } : {}),
    attributeDefinitions,
    glossaryDefinitions,
    protectedRanges,
  };
}
