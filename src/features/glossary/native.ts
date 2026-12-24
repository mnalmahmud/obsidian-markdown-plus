import type { NativeNode } from '../../core/syntax';
import { advancePoint, type SourcePoint } from '../../core/positions';

type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): SourcePoint };
interface Parser {
  tokenizeInline(source: string, point: SourcePoint): NativeNode[];
}
const literal = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment', 'yaml']);
const key = (term: string) => term.trim().replace(/\s+/g, ' ').toLowerCase();
export function glossaryDefinition(this: Parser, eat: Eat, source: string, silent?: boolean) {
  const match = /^ {0,3}\[\?([^\]\n]+)\]:[ \t]*([^\n]+)((?:\n[ \t]{4}[^\n]+)*)/.exec(source);
  if (!match || !match[1].trim()) return;
  if (silent) return true;
  const start = eat.now(),
    prefix = match[0].length - match[2].length - match[3].length;
  const children = this.tokenizeInline(
    match[0].slice(prefix),
    advancePoint(start, source.slice(0, prefix)),
  );
  return eat(match[0])({
    type: 'paragraph',
    glossary: { term: match[1].trim(), definition: true },
    referenceSource: match[0],
    data: { hName: 'span' },
    children,
  });
}
export function glossaryReference(this: Parser, eat: Eat, source: string, silent?: boolean) {
  if (!source.startsWith('[?')) return;
  let end = 2,
    depth = 1,
    quoted = '',
    width = 0;
  for (; end < source.length; end++) {
    const c = source[end];
    if (c === '\\') {
      end++;
      continue;
    }
    if (c === '\n') return;
    if (c === '`' || c === '$') {
      let run = 1;
      while (source[end + run] === c) run++;
      if (!quoted) {
        quoted = c;
        width = run;
      } else if (quoted === c && width === run) quoted = '';
      end += run - 1;
      continue;
    }
    if (quoted) continue;
    if (c === '[') depth++;
    if (c === ']' && --depth === 0) break;
  }
  if (source[end] !== ']' || source[end + 1] === '(' || source[end + 1] === '[') return;
  const content = source.slice(2, end),
    inline = /^\(([^)]+)\)[ \t]+(.+)$/.exec(content);
  const term = (inline?.[1] ?? content).trim();
  if (!term || term.startsWith('(')) return;
  if (silent) return true;
  const raw = source.slice(0, end + 1),
    start = eat.now();
  return eat(raw)({
    type: 'paragraph',
    referenceSource: raw,
    glossary: { term, ...(inline ? { inline: true } : {}) },
    data: { hName: 'span' },
    children: inline
      ? this.tokenizeInline(
          inline[2],
          advancePoint(start, source.slice(0, 2 + content.length - inline[2].length)),
        )
      : [{ type: 'text', value: raw }],
  });
}
glossaryReference.locator = (source: string, from: number) => source.indexOf('[?', from);

/** Document-local terms have their own semantic glossary, never a footnote sequence. */
export function resolveGlossary(root: NativeNode) {
  const definitions = new Map<string, NativeNode | undefined>(),
    references: NativeNode[] = [],
    definitionNodes: NativeNode[] = [];
  const contexts = new Map<NativeNode, Record<string, string>>();
  const report = (text: string) => (root.diagnostics ??= []).push(text);
  const visit = (node: NativeNode, link = false, inherited: Record<string, string> = {}) => {
    const attributes = node.presentation?.attributes ?? node.div ?? {};
    const context = {
      ...inherited,
      ...(attributes.lang ? { lang: attributes.lang } : {}),
      ...(attributes.dir ? { dir: attributes.dir } : {}),
    };
    if (literal.has(node.type)) return;
    if (node.glossary) {
      contexts.set(node, context);
      if (link) {
        node.children = [{ type: 'text', value: node.referenceSource ?? '' }];
        delete node.glossary;
        return;
      }
      if (node.glossary.definition) definitionNodes.push(node);
      const name = key(node.glossary.term);
      node.glossary.key = name;
      if (node.glossary.definition || node.glossary.inline) {
        if (definitions.has(name)) {
          definitions.set(name, undefined);
          report(`Duplicate glossary term: ${node.glossary.term}`);
        } else definitions.set(name, node);
      }
      if (!node.glossary.definition && !link) references.push(node);
      return;
    }
    node.children?.forEach((child) =>
      visit(child, link || ['link', 'ilink', 'linkReference'].includes(node.type), context),
    );
  };
  visit(root);
  for (const node of definitionNodes)
    if (!definitions.get(key(node.glossary!.term))) {
      node.children = [{ type: 'text', value: node.referenceSource }];
      node.data = { hName: 'span' };
    }
  const entries = new Map<NativeNode, NativeNode>();
  for (const definition of definitions.values()) {
    if (!definition) continue;
    const target = definition.glossary!.key!;
    const entry: NativeNode = {
      type: 'paragraph',
      position: definition.position,
      data: { hName: 'dl', hProperties: { className: 'extended-markdown-glossary' } },
      children: [
        {
          type: 'paragraph',
          data: {
            hName: 'dt',
            hProperties: {
              id: 'extended-markdown-glossary-' + encodeURIComponent(target),
              'data-extended-markdown-glossary-target': String(target),
            },
          },
          children: [{ type: 'text', value: definition.glossary!.term }],
        },
        {
          type: 'paragraph',
          data: { hName: 'dd', hProperties: contexts.get(definition) },
          presentation: {
            feature: 'glossaries',
            attributes: contexts.get(definition) ?? {},
            hidden: [],
          },
          children: definition.children,
        },
      ],
    };
    entries.set(definition, entry);
    if (definition.glossary!.definition) {
      definition.previewNode = entry;
      definition.presentation = {
        feature: 'glossaries',
        attributes: {},
        hidden: [...(definition.presentation?.hidden ?? []), definition.position!],
      };
      definition.children = [];
      definition.data = { hName: 'span' };
    }
  }
  const used = new Set<NativeNode>();
  for (const ref of references) {
    const definition = definitions.get(key(ref.glossary!.term));
    if (!definition) {
      ref.children = [{ type: 'text', value: ref.referenceSource! }];
      report(`Unresolved glossary term: ${ref.glossary!.term}`);
      continue;
    }
    const target = definition.glossary!.key!;
    used.add(entries.get(definition)!);
    ref.glossary!.target = target;
    ref.children = [{ type: 'text', value: ref.glossary!.term }];
    ref.data = {
      hName: 'a',
      hProperties: {
        ...ref.data?.hProperties,
        href: '#extended-markdown-glossary-' + encodeURIComponent(encodeURIComponent(target)),
        'data-extended-markdown-glossary-reference': String(target),
      },
    };
    ref.presentation = {
      feature: 'glossaries',
      text: ref.glossary!.term,
      attributes: ref.presentation?.attributes ?? {},
      hidden: ref.presentation?.hidden ?? [],
    };
  }
  if (used.size)
    root.children!.push({
      type: 'paragraph',
      position: root.position && { start: root.position.end, end: root.position.end },
      data: {
        hName: 'dl',
        hProperties: { className: 'extended-markdown-glossary', 'aria-label': 'Glossary' },
      },
      children: [...used].flatMap((entry) => entry.children!),
    });
}
