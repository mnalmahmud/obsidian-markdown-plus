import { preparePresentation } from './presentation';
import { plainProseLine } from './changes';
import type { DocumentTarget } from '../core/types';
import { ContextResolver, directionOf } from '../core/context';
import type { DocumentNode, DocumentStructure } from '../core/structure';
import type { NumberingRegistry } from '../core/registry';
import type {
  Anchors,
  CitationModel,
  Context,
  DocumentModel,
  FootnoteDefinition,
  FootnoteModel,
  ListModel,
  ListItem,
  FootnoteReference,
  Metadata,
  Span,
} from '../core/types';

type ListDraft = Omit<ListModel, 'items'> & { items: ListItem[] };
type FootnoteDraft = Omit<FootnoteModel, 'context' | 'definition' | 'references'> & {
  context: Context;
  definition?: Span;
  references: FootnoteReference[];
};
interface Scope {
  context?: Context;
  headings: { level: number; context: Context }[];
  previous?: { context: Context; to: number };
}

/** Resolve context and ordinal relationships from source facts, independent of native rendering. */
export function resolveDocument(
  structure: DocumentStructure,
  registry: NumberingRegistry,
  environment = '',
): DocumentModel {
  const { root: tree, frontmatter, source: text } = structure,
    source = text.text,
    lineOffsets = text.lines,
    diagnostics = [...structure.diagnostics];
  const lineStart = (line: number) => text.lines[line] ?? source.length;
  const span = (node: DocumentNode): Span => ({
    from: lineStart((node.line ?? 1) - 1),
    to: lineStart(node.endLine ?? 1),
  });
  const raw = (node: DocumentNode) =>
    node.range ? source.slice(node.range.from, node.range.to) : '';
  const targets = new Map<string, DocumentTarget>();
  const outline: NonNullable<DocumentModel['outline']>[number][] = [];
  const frontmatterRange = tree.children.find((node) => node.type === 'yaml')?.range;
  const markup = [...structure.markup];
  const properties = frontmatter as Record<string, unknown> | undefined;
  const metadata: Metadata = {
    lang: typeof properties?.lang === 'string' ? properties.lang : undefined,
    dir: ['ltr', 'rtl', 'auto'].includes(String(properties?.dir))
      ? (properties!.dir as Metadata['dir'])
      : undefined,
  };
  if (tree.children?.some((node) => node.type === 'yaml' && node.value?.trim()) && !frontmatter)
    diagnostics.push('Invalid YAML frontmatter');
  function prose(node: DocumentNode): string {
    if (node.collection) return '';
    if (node.citation || node.documentReference || node.generatedLabel) return '';
    if (
      [
        'comment',
        'code',
        'inlineCode',
        'math',
        'yaml',
        'html',
        'footnoteDefinition',
        'footnoteReference',
        'footnote',
        'image',
        'imageReference',
        'iembed',
        'definition',
        'blockid',
      ].includes(node.type)
    )
      return '';
    if (node.type === 'text') return node.value ?? '';
    if (node.type === 'ilink') return node.title ?? '';
    if (node.type === 'link' && !raw(node).startsWith('[')) return '';
    return (node.children ?? [])
      .map(prose)
      .join(' ')
      .replace(/^\[![^\]]+\][+-]?\s*/, '');
  }
  const resolver = new ContextResolver(registry, diagnostics, prose(tree)),
    base = resolver.fallback(metadata),
    note = resolver.explicit(metadata);
  const lists: ListDraft[] = [],
    footnotes = new Map<number, FootnoteDraft>(),
    namedFootnoteReferences: (Span & { id: string })[] = [],
    divs: (Span & { opening: Span; closing?: Span })[] = [],
    definitions = new Map<string, FootnoteDefinition>(),
    definitionNodes = new Map<string, DocumentNode>();
  const anchors: {
    headings: Anchors['headings'][number][];
    blocks: Record<string, Span>;
    quoted: Record<string, Span & { quote: number }>;
  } = {
    headings: [],
    blocks: Object.create(null) as Record<string, Span>,
    quoted: Object.create(null) as Record<string, Span & { quote: number }>,
  };
  const inherited = (scope: Scope) => scope.context ?? scope.headings.at(-1)?.context ?? base;
  const local = (override: Metadata | undefined, natural: Context, scope: Scope) => {
    const dir = natural.explicitDir ?? inherited(scope).explicitDir ?? metadata.dir;
    const context = dir ? { ...natural, dir, explicitDir: dir } : natural;
    return resolver.explicit(override, context) ?? context;
  };
  function reference(node: DocumentNode, context: Context) {
    if (!node.range) return;
    const from = node.range.from,
      to = node.range.to,
      inline = node.type === 'footnote';
    if (
      (!node.citation && !source.startsWith(inline ? '^[' : '[^', from)) ||
      to <= from ||
      to > source.length
    ) {
      if (node.ordinal)
        diagnostics.push('Native reference range does not match the current source');
      return;
    }
    if (!inline && node.identifier && source[to - 1] === ']')
      namedFootnoteReferences.push({ from, to, id: node.identifier.toLowerCase() });
    if (!node.ordinal) return;
    let footnote = footnotes.get(node.ordinal);
    if (!footnote) {
      footnote = {
        id: inline ? `inline:${node.ordinal}` : String(node.identifier).toLowerCase(),
        ordinal: node.ordinal,
        context,
        references: [],
      };
      footnotes.set(node.ordinal, footnote);
    }
    footnote.references.push({
      from,
      to,
      occurrence: node.occurrence ?? 0,
      inline,
      ...(node.margin ? { margin: true } : {}),
    });
  }
  const nodeMetadata = (node: DocumentNode) => node.metadata;
  function inlines(nodes: readonly DocumentNode[], context: Context) {
    function visit(node: DocumentNode, inherited: Context) {
      if (['comment', 'html', 'code', 'inlineCode', 'math', 'inlineMath'].includes(node.type))
        return;
      const scoped = resolver.explicit(nodeMetadata(node), inherited) ?? inherited;
      if (node.documentTarget && node.range)
        targets.set(node.documentTarget.id, {
          ...node.documentTarget,
          context: scoped,
          target: node.range.from,
        });
      if (node.type === 'footnote' || node.type === 'footnoteReference') reference(node, scoped);
      for (const child of node.children ?? []) visit(child, scoped);
    }
    nodes.forEach((node) => visit(node, context));
  }
  function blocks(nodes: readonly DocumentNode[], scope: Scope, parent?: ListModel) {
    for (const node of nodes) {
      if (node.collection) {
        scope.previous = undefined;
        continue;
      }
      const bounds = span(node),
        text = prose(node),
        override = nodeMetadata(node);
      if (node.documentTarget && node.range)
        targets.set(node.documentTarget.id, {
          ...node.documentTarget,
          context: local(override, inherited(scope), scope),
          target: node.range.from,
        });
      if (node.id && node.type !== 'blockid') anchors.blocks[node.id.toLowerCase()] = bounds;
      if (node.type === 'blockid') continue;
      if (node.div) {
        const context = local(node.div.metadata, inherited(scope), scope);
        divs.push({
          from: node.range!.from,
          to: node.range!.to,
          opening: node.div.opening,
          closing: node.div.closing,
        });
        blocks(node.children ?? [], { context, headings: [] }, parent);
        scope.previous = undefined;
        continue;
      }
      if (node.type === 'heading') {
        const level = node.depth ?? 1;
        while (scope.headings.length && scope.headings.at(-1)!.level >= level) scope.headings.pop();
        const enclosing = scope.headings.at(-1)?.context ?? inherited(scope);
        const natural =
          enclosing.origin === 'metadata'
            ? enclosing
            : (note ?? resolver.prose(text, enclosing, 'section heading') ?? base);
        scope.headings.push({ level, context: local(override, natural, scope) });
        anchors.headings.push({ ...bounds, heading: node.heading ?? text, level });
        if (node.outline) {
          const context = scope.headings.at(-1)!.context;
          outline.push({ ...bounds, ...node.outline, level, context });
          if (node.outline.numbers) {
            const from =
              node.children.find((child) => child.range)?.range?.from ?? node.range!.from;
            markup.push({
              from,
              to: from,
              kind: 'inline',
              feature: 'navigation',
              attributes: {},
              hidden: [],
              heading: { numbers: node.outline.numbers, context },
            });
          }
        }
        inlines(node.children ?? [], scope.headings.at(-1)!.context);
        scope.previous = undefined;
        continue;
      }
      if (node.type === 'list') {
        let list: ListDraft | undefined;
        if (node.ordered) {
          const first = node.children?.[0]?.children?.find((child) => child.type === 'paragraph'),
            previous = scope.previous;
          const gap = previous
            ? source
                .slice(previous.to, bounds.from)
                .replace(/^[ \t]*(?:>[ \t]*)*\^[A-Za-z0-9-]+[ \t]*$/gm, '')
            : '';
          const eligible = previous && gap.split(/\r\n?|\n/).every((line) => /^[\s>]*$/.test(line));
          const container = scope.context?.origin !== 'fallback' ? scope.context : undefined;
          const heading = scope.headings.at(-1)?.context;
          const natural =
            (container?.origin === 'metadata' ? container : undefined) ??
            parent?.context ??
            (eligible && previous.context.origin === 'metadata' ? previous.context : undefined) ??
            (heading?.origin === 'metadata' ? heading : undefined) ??
            (note?.forced ? note : undefined) ??
            (eligible ? previous.context : undefined) ??
            container ??
            heading ??
            note ??
            resolver.prose(first ? prose(first) : '', undefined, 'first list item') ??
            base;
          const context = local(override, natural, scope);
          list = {
            numbering: node.numbering,
            key: node.key ?? '',
            index: node.index ?? -1,
            ...bounds,
            line: (node.line ?? 1) - 1,
            endLine: node.endLine ?? 1,
            context: {
              ...context,
              dir:
                context.explicitDir ??
                parent?.context.dir ??
                context.dir ??
                directionOf(first ? prose(first) : ''),
            },
            items: listItems(node, structure.source, span),
          };
          lists.push(list);
        }
        const context = list?.context ?? local(override, inherited(scope), scope);
        scope.previous = undefined;
        for (const item of node.children ?? []) {
          if (item.id) anchors.blocks[item.id.toLowerCase()] = span(item);
          blocks(item.children ?? [], { context, headings: [] }, list ?? parent);
        }
        continue;
      }
      if (node.content === 'inlines') {
        const natural =
          (scope.context?.origin === 'metadata' ? scope.context : undefined) ??
          note ??
          resolver.prose(text, undefined, 'table cell') ??
          inherited(scope);
        inlines(node.children ?? [], local(override, natural, scope));
        scope.previous = undefined;
        continue;
      }
      if (node.type === 'blockquote' || node.content === 'blocks') {
        const context = local(override, inherited(scope), scope);
        scope.previous = undefined;
        blocks(node.children ?? [], { context, headings: [] }, parent);
        continue;
      }
      if (node.type === 'table') {
        const context = override ? local(override, inherited(scope), scope) : scope.context;
        scope.previous = undefined;
        for (const row of node.children ?? [])
          for (const cell of row.children ?? []) {
            const natural =
              context ?? note ?? resolver.prose(prose(cell), undefined, 'table cell') ?? base;
            inlines(cell.children ?? [], natural);
          }
        continue;
      }
      if (node.type === 'footnoteDefinition') {
        const id = String(node.identifier).toLowerCase();
        definitionNodes.set(id, node);
        definitions.set(id, {
          ...bounds,
          id,
          text: (node.children ?? []).map(prose).join(' '),
          ...definitionFacts(node, id, bounds.from, structure.source),
          ...(definitions.has(id) ? { ambiguous: true } : {}),
        });
        blocks(node.children ?? [], { context: inherited(scope), headings: [] }, undefined);
        scope.previous = undefined;
        continue;
      }
      if (node.type === 'paragraph') {
        const established =
          resolver.explicit(override, inherited(scope)) ??
          resolver.prose(text, undefined, 'local paragraph');
        const natural =
          (scope.context?.origin !== 'fallback' ? scope.context : undefined) ??
          scope.headings.at(-1)?.context ??
          note ??
          established ??
          inherited(scope);
        const context = local(override, natural, scope);
        scope.previous = established ? { context, to: bounds.to } : undefined;
        inlines(node.children ?? [], context);
        continue;
      }
      scope.previous = undefined;
    }
  }
  blocks(tree.children ?? [], { headings: [] });
  quotedBlocks(tree.children ?? [], span, anchors.quoted);
  const examples = new Map<string, { ordinal: number; context: Context; target: number }>();
  for (const list of lists)
    for (const item of list.items)
      if (item.example && !examples.has(item.example))
        examples.set(item.example, {
          ordinal: item.ordinal,
          context: list.context,
          target: item.marker.from,
        });
  for (const footnote of footnotes.values()) {
    const definition = definitionNodes.get(footnote.id);
    if (definition?.range) {
      const from = definition.range.from,
        match = /^\[\^[^\]]+\]:/.exec(source.slice(from));
      if (match) footnote.definition = { from, to: from + match[0].length };
    }
  }
  const indexes = {
    proseLines: plainLines(tree, text),
    items: new Map(
      lists.flatMap((list) =>
        list.items.map((item) => [item.marker.from, { list, item }] as const),
      ),
    ),
    identifiers: new Map(
      [...footnotes.values()].filter((f) => !f.references[0]?.inline).map((f) => [f.id, f]),
    ),
    definitions: new Map(definitions),
  };
  return preparePresentation(
    {
      environment,
      properties: properties ?? {},
      outline,
      targets,
      crossReferenceKeys: structure.crossReferenceKeys,
      codeNotes: structure.codeNotes,
      referenceOptions: structure.referenceOptions,
      frontmatter: frontmatterRange,
      citations: citationsInOrder(tree, definitionNodes),
      examples,
      markup,
      key: structure.key,
      indexes,
      source,
      protectedRanges: structure.protectedRanges,
      metadata,
      lists,
      divs,
      footnotes: [...footnotes.values()].sort((a, b) => a.ordinal - b.ordinal),
      ...(namedFootnoteReferences.length ? { namedFootnoteReferences } : {}),
      definitions: [...definitions.values()],
      diagnostics,
      lineOffsets,
      anchors,
    },
    registry,
  );
}

/** Find the block IDs in callouts and quotes, which Obsidian's own index leaves out. */
function quotedBlocks(
  nodes: readonly DocumentNode[],
  span: (node: DocumentNode) => Span,
  quoted: Record<string, Span & { quote: number }>,
  quote = 0,
  item?: DocumentNode,
): void {
  nodes.forEach((node, at) => {
    const last = node.children?.at(-1),
      // On a line of its own, an ID names the block before it.
      [id, named] =
        node.type === 'blockid'
          ? [node.id, nodes[at - 1]]
          : [last?.type === 'blockid' ? last.id : undefined, item ?? node];
    if (['blockquote', 'list', 'listItem'].includes(node.type) || node.div)
      quotedBlocks(
        node.children ?? [],
        span,
        quoted,
        quote + Number(node.type === 'blockquote'),
        node.type === 'listItem' ? node : undefined,
      );
    else if (quote && id && named) quoted[id.toLowerCase()] = { ...span(named), quote };
  });
}

/** The items of an ordered list, with the place of each marker. */
function listItems(
  node: DocumentNode,
  { text: source, lines }: DocumentStructure['source'],
  span: (node: DocumentNode) => Span,
): ListItem[] {
  const items: ListItem[] = [];
  for (const item of node.children ?? []) {
    if (!item.range) continue;
    const start = item.range.from,
      line = item.line! - 1,
      match = (
        node.exampleList
          ? /^[>\t ]*(\(\d*@[\p{L}\p{N}_-]*\))(?=[ \t]|$)/u
          : node.numbering
            ? /^[>\t ]*(\(?(?:\d+|[A-Za-z]+|#)[.)])(?=[ \t]|$)/
            : /^[>\t ]*(\d{1,9}[.)])(?=[ \t]|$)/
      ).exec(source.slice(start, lines[line + 1] ?? source.length));
    if (match) {
      const from = start + match[0].length - match[1].length;
      items.push({
        example: item.example?.label,
        key: item.key ?? '',
        ...span(item),
        line,
        marker: { from, to: from + match[1].length },
        ordinal: (node.start ?? Number.parseInt(match[1], 10)) + items.length,
      });
    }
  }
  return items;
}

/** Lines that are a whole paragraph of plain text. An edit there cannot change the structure. */
function plainLines(tree: DocumentNode, { text: source, lines }: DocumentStructure['source']) {
  const lineStart = (line: number) => lines[line] ?? source.length;
  const proseLines = new Set<number>();
  for (const node of tree.children ?? []) {
    const line = node.line,
      text = node.range ? source.slice(node.range.from, node.range.to) : '';
    if (
      line === undefined ||
      node.type !== 'paragraph' ||
      node.collection ||
      node.children?.length !== 1 ||
      node.children[0].type !== 'text' ||
      text !== node.children[0].value ||
      !plainProseLine(text)
    )
      continue;
    const previous = line > 1 ? source.slice(lineStart(line - 2), lineStart(line - 1)) : '';
    const following = source.slice(lineStart(line), lineStart(line + 1));
    if (/^[ \t\r\n]*$/.test(previous + following)) proseLines.add(line);
  }
  return proseLines;
}

/** Citations in reading order. The ones in a footnote count where the note first refers to it. */
function citationsInOrder(tree: DocumentNode, definitions: ReadonlyMap<string, DocumentNode>) {
  const citations: CitationModel[] = [];
  const seen = new Set<string>();
  const collectCitations = (node: DocumentNode, note?: number) => {
    if (
      [
        'footnoteDefinition',
        'comment',
        'html',
        'code',
        'inlineCode',
        'math',
        'inlineMath',
        'yaml',
      ].includes(node.type)
    )
      return;
    if (node.type === 'footnoteReference' && node.ordinal && node.identifier) {
      const id = node.identifier.toLowerCase();
      if (!seen.has(id)) {
        seen.add(id);
        definitions.get(id)?.children?.forEach((child) => collectCitations(child, node.ordinal));
      }
      return;
    }
    if (node.type === 'footnote' && !node.citation) note = node.ordinal;
    if (node.citation && node.range)
      citations.push({
        ...node.citation,
        ordinal: node.ordinal,
        note,
        from: node.range.from,
        to: node.range.to,
      });
    node.children?.forEach((child) => collectCitations(child, note));
  };
  collectCitations(tree);
  return citations;
}

/** Where the name of a footnote definition is, and which other footnotes it refers to. */
function definitionFacts(
  node: DocumentNode,
  id: string,
  from: number,
  { text: source, lines }: DocumentStructure['source'],
) {
  const lineEnd = lines[node.line ?? 1] ?? source.length;
  const opening = source.indexOf('[^', node.range?.from ?? from);
  const marker =
    opening >= from && opening < lineEnd
      ? /^\[\^([^\]\r\n]+)\]:/.exec(source.slice(opening, lineEnd))
      : null;
  const dependencies = new Set<string>();
  const collect = (child: DocumentNode) => {
    if (
      ['comment', 'code', 'inlineCode', 'math', 'image', 'imageReference', 'html'].includes(
        child.type,
      )
    )
      return;
    if (child.type === 'footnoteReference')
      dependencies.add(String(child.identifier).toLowerCase());
    child.children?.forEach(collect);
  };
  node.children?.forEach(collect);
  return {
    dependencies: [...dependencies],
    ...(marker?.[1].toLowerCase() === id
      ? { marker: { from: opening + 2, to: opening + 2 + marker[1].length } }
      : {}),
  };
}
