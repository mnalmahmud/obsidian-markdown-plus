import type { NativeNode } from '../../core/syntax';
import {
  attributeEnd,
  parseAttributes,
  parseAttributeList,
  AttributeResolver,
  safeAttributes,
  type AttributeList,
} from './parse';

import { advancePoint as advance, type SourcePoint as Point } from '../../core/positions';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): Point };
interface InlineParser {
  tokenizeInline(source: string, position: Point): NativeNode[];
}

const range = (start: Point, source: string) => ({ start, end: advance(start, source) });

export function attributeToken(eat: Eat, source: string, silent?: boolean) {
  const end = attributeEnd(source);
  const list = end && parseAttributeList(source.slice(0, end));
  if (!end || !list || list.definition) return;
  if (silent) return true;
  return eat(source.slice(0, end))({ type: 'extendedAttributes', value: source.slice(0, end) });
}
attributeToken.locator = (source: string, from: number) => source.indexOf('{', from);

export function spanToken(this: InlineParser, eat: Eat, source: string, silent?: boolean) {
  if (source[0] !== '[' || source[1] === '[' || source[1] === '^') return;
  let depth = 1,
    code = 0;
  for (let i = 1; i < source.length; i++) {
    if (source[i] === '\\') {
      i++;
      continue;
    }
    if (source[i] === '`') {
      let length = 1;
      while (source[i + length] === '`') length++;
      if (!code) code = length;
      else if (code === length) code = 0;
      i += length - 1;
      continue;
    }
    if (code) continue;
    if (source[i] === '[') depth++;
    if (source[i] !== ']' || --depth !== 0) continue;
    const end = attributeEnd(source, i + 1);
    if (!end) return;
    const parsed = parseAttributes(source.slice(i + 1, end)),
      attributes = parsed && safeAttributes(parsed, true);
    if (!attributes) return;
    if (silent) return true;
    const start = eat.now(),
      contentStart = advance(start, '['),
      content = source.slice(1, i);
    return eat(source.slice(0, end))({
      type: 'paragraph',
      attributeSources: [source.slice(i + 1, end)],
      referenceSource: source.slice(0, i + 1),
      data: { hName: 'span', hProperties: {} },
      presentation: {
        attributes: {},
        hidden: [
          range(start, '['),
          range(advance(start, source.slice(0, i)), source.slice(i, end)),
        ],
      },
      children: this.tokenizeInline(content, contentStart),
    });
  }
}
spanToken.locator = (source: string, from: number) => source.indexOf('[', from);

const literal = new Set(['code', 'inlineCode', 'html', 'comment', 'math', 'inlineMath', 'yaml']);
const inline = new Set([
  'link',
  'ilink',
  'linkReference',
  'image',
  'imageReference',
  'inlineCode',
  'iembed',
  'emphasis',
  'strong',
  'delete',
]);
const eligible = (node?: NativeNode) =>
  node &&
  ![
    'yaml',
    'html',
    'comment',
    'definition',
    'footnoteDefinition',
    'extendedBlockAttributes',
    'extendedAttributeDefinition',
    'extendedInvalidAttributes',
  ].includes(node.type);
function conceal(node: NativeNode) {
  node.type = 'paragraph';
  node.data = { hName: 'span', hProperties: {} };
  node.children = [];
  node.presentation = { attributes: {}, hidden: node.position ? [node.position] : [] };
}

/** Attach syntax to native AST owners, then resolve every feature through one document index. */
export function applyAttributes(root: NativeNode, navigation = true, footnotes = true): void {
  const report = (message: string) => (root.diagnostics ??= []).push(message),
    resolver = new AttributeResolver(report),
    definitions: { offset: number; list: AttributeList }[] = [];
  const collect = (node: NativeNode) => {
    if (literal.has(node.type)) return;
    if (node.type === 'extendedAttributeDefinition') {
      const list = parseAttributeList(node.value!)!;
      node.attributeDefinition = list.definition;
      definitions.push({ offset: node.position?.start.offset ?? 0, list });
      conceal(node);
    } else if (node.type === 'extendedInvalidAttributes') {
      report(`Invalid attribute syntax at line ${node.position?.start.line}`);
      node.type = 'paragraph';
      node.children = [{ type: 'text', value: node.value, position: node.position }];
    } else node.children?.forEach(collect);
  };
  collect(root);
  for (const definition of definitions.sort((a, b) => a.offset - b.offset))
    resolver.define(definition.list);
  const attach = (node: NativeNode) => {
    if (literal.has(node.type) || !node.children) return;
    if (node.type === 'listItem' || ['dt', 'dd'].includes(node.data?.hName ?? '')) {
      const content = node.children[0]?.type === 'paragraph' ? node.children[0] : node;
      while (
        content.children?.[0]?.type === 'extendedAttributes' &&
        parseAttributeList(content.children[0].value!)?.kramdown
      ) {
        const item = content.children.shift()!;
        (node.attributeSources ??= []).push(item.value!);
        node.presentation ??= { attributes: {}, hidden: [] };
        if (item.position) node.presentation.hidden.push(item.position);
      }
    }
    node.children.forEach(attach);
    const children: NativeNode[] = [];
    for (const child of node.children) {
      const previous = children.at(-1);
      if (child.type === 'extendedAttributes') {
        const list = parseAttributeList(child.value!)!;
        if (list.kramdown && !list.references.length && !Object.keys(list.attributes).length) {
          conceal(child);
          children.push(child);
          continue;
        }
        if (
          previous &&
          (inline.has(previous.type) ||
            previous.data?.hProperties?.['data-extended-markdown-target-attributes'] !==
              undefined ||
            (previous.data?.hName === 'span' && previous.attributeSources))
        ) {
          if (['image', 'imageReference'].includes(previous.type)) {
            children.push({
              type: 'paragraph',
              position: previous.position,
              attributeSources: [child.value!],
              data: {
                hName: 'span',
                hProperties: { 'data-extended-markdown-previous-attributes': '{}' },
              },
              presentation: {
                element: 'embed',
                attributes: {},
                hidden: child.position ? [child.position] : [],
              },
              children: [],
            });
          } else if (['strong', 'emphasis', 'delete', 'inlineCode'].includes(previous.type)) {
            (previous.attributeSources ??= []).push(child.value!);
            previous.presentation ??= { attributes: {}, hidden: [] };
            if (child.position) previous.presentation.hidden.push(child.position);
          } else if (
            previous.data?.hProperties?.['data-extended-markdown-target-attributes'] !==
              undefined ||
            (previous.data?.hName === 'span' && previous.attributeSources)
          ) {
            (previous.attributeSources ??= []).push(child.value!);
            if (child.position) previous.presentation!.hidden.push(child.position);
          } else
            children[children.length - 1] = {
              type: 'paragraph',
              position: previous.position,
              attributeSources: [child.value!],
              data: {
                hName: 'span',
                hProperties: { 'data-extended-markdown-target-attributes': '{}' },
              },
              presentation: {
                element: previous.type === 'iembed' ? 'embed' : undefined,
                attributes: {},
                hidden: child.position ? [child.position] : [],
              },
              children: [previous],
            };
          continue;
        }
        if (list.kramdown) {
          if (list.references.length || Object.keys(list.attributes).length)
            report(`Unattached inline attributes at line ${child.position?.start.line}`);
          conceal(child);
        } else child.type = 'text';
      }
      children.push(child);
    }
    node.children = children;
    for (let i = 0; i < children.length; i++) {
      const first = children[i];
      if (first.type !== 'extendedBlockAttributes') continue;
      const list = parseAttributeList(first.value!)!,
        group = [first];
      if (list.kramdown)
        while (
          children[i + group.length]?.type === 'extendedBlockAttributes' &&
          parseAttributeList(children[i + group.length].value!)?.kramdown &&
          children[i + group.length].position!.start.line === group.at(-1)!.position!.end.line + 1
        )
          group.push(children[i + group.length]);
      const previous = children[i - 1],
        next = children[i + group.length];
      const target =
        (list.kramdown || (previous?.type === 'math' && list.attributes.id?.startsWith('eq:'))) &&
        eligible(previous) &&
        previous!.position?.end.line === first.position!.start.line - 1
          ? previous
          : eligible(next) && next!.position?.start.line === group.at(-1)!.position!.end.line + 1
            ? next
            : undefined;
      if (!target) {
        for (const item of group) {
          if (list.kramdown) {
            report(`Unattached block attributes at line ${item.position?.start.line}`);
            conceal(item);
          } else {
            item.type = 'paragraph';
            item.children = [{ type: 'text', value: item.value, position: item.position }];
          }
        }
        i += group.length - 1;
        continue;
      }
      const sources = group.map((item) => item.value!);
      const builtins =
        target.type === 'list'
          ? ['toc', 'footnotes'].filter(
              (name) =>
                (name === 'toc' ? navigation : footnotes) &&
                !resolver.has(name) &&
                group.some((item) => parseAttributeList(item.value!)?.references.includes(name)),
            )
          : [];
      const builtin = builtins.length === 1 ? (builtins[0] as 'toc' | 'footnotes') : undefined;
      if (builtins.length > 1) report('A list cannot place both contents and footnotes.');
      if (builtin) {
        for (let index = 0; index < sources.length; index++) {
          const parsed = parseAttributeList(sources[index])!;
          sources[index] =
            '{: ' +
            [
              ...parsed.references.filter((name) => name !== builtin),
              ...Object.entries(parsed.attributes).map(
                ([key, value]) => key + '=' + JSON.stringify(value),
              ),
            ].join(' ') +
            '}';
        }
      }
      if (
        !safeAttributes(resolver.resolve([...(target.attributeSources ?? []), ...sources]), true)
      ) {
        // Keep rejected block syntax beside its owner, never as a table row or list item.
        for (const item of group) {
          report(`Unsafe or unsupported attributes at line ${item.position?.start.line}`);
          item.type = 'paragraph';
          item.children = [{ type: 'text', value: item.value, position: item.position }];
        }
        i += group.length - 1;
        continue;
      }
      if (builtin) {
        target.collection = { kind: builtin, ordered: !!target.ordered };
        if (target.position && group.at(-1)!.position!.end.offset > target.position.end.offset)
          target.position.end = { ...group.at(-1)!.position!.end };
      }
      (target.attributeSources ??= []).push(...sources);
      target.presentation ??= { attributes: {}, hidden: [] };
      target.presentation.hidden.push(
        ...group.flatMap((item) => (item.position ? [item.position] : [])),
      );
      children.splice(i, group.length);
      i--;
    }
  };
  attach(root);
  const ids = new Set<string>();
  const reserve = (node: NativeNode) => {
    if (node.id) ids.add(node.id);
    if (!literal.has(node.type)) node.children?.forEach(reserve);
  };
  reserve(root);
  const apply = (node: NativeNode) => {
    if (node.attributeSources?.length) {
      if (node.type === 'code') {
        const child = { ...node };
        delete child.attributeSources;
        delete child.presentation;
        node.type = 'paragraph';
        node.children = [child];
        node.data = {
          hName: 'div',
          hProperties: { 'data-extended-markdown-target-attributes': '{}' },
        };
      }
      const parsed = {
        ...resolver.resolve(
          node.attributeSources,
          inline.has(node.type) || node.data?.hName === 'span',
        ),
      };
      const requestedId = parsed.id;
      if (
        parsed.id &&
        (node.type === 'heading' || (node.id && node.id !== parsed.id) || ids.has(parsed.id))
      ) {
        if (!(node.type === 'heading' && parsed.id.startsWith('sec:')))
          report(`Attribute ID cannot replace a native or duplicate identity: ${parsed.id}`);
        delete parsed.id;
      }
      const attributes = safeAttributes(parsed, true);
      if (!attributes) {
        report(`Unsafe or unsupported attributes at line ${node.position?.start.line}`);
        // Retain rejected syntax; a definition cannot hide unrelated prose.
        node.presentation && (node.presentation.hidden = []);
        if (!node.div)
          node.children?.push(...node.attributeSources.map((value) => ({ type: 'text', value })));
      } else {
        if (requestedId && safeAttributes({ id: requestedId }, true))
          node.attributeId = requestedId;
        if (attributes.id) ids.add(attributes.id);
        const existing = node.presentation?.attributes ?? {};
        const effective = { ...existing, ...attributes };
        if (existing.className && attributes.className)
          effective.className = existing.className + ' ' + attributes.className;
        const properties = { ...node.data?.hProperties },
          domAttributes = { ...effective };
        // Custom identities are assigned only after checking the rendered document's native IDs.
        delete domAttributes.id;
        delete domAttributes.hidden;
        delete properties.hidden;
        for (const key of ['number', 'label']) {
          delete domAttributes[key];
          delete properties[key];
        }
        if (node.div && properties.id === node.div.id) delete properties.id;
        if (node.div) {
          node.div = { ...parsed, ...attributes };
          node.data = {
            ...node.data,
            hProperties: {
              ...properties,
              ...domAttributes,
              'data-extended-markdown-self-attributes': JSON.stringify(effective),
            },
          };
        } else if (properties['data-extended-markdown-previous-attributes'] !== undefined)
          node.data!.hProperties = {
            ...properties,
            'data-extended-markdown-previous-attributes': JSON.stringify(effective),
          };
        else if (properties['data-extended-markdown-target-attributes'] !== undefined)
          node.data!.hProperties = {
            ...properties,
            'data-extended-markdown-target-attributes': JSON.stringify(effective),
          };
        else {
          node.data = {
            ...node.data,
            hProperties: {
              ...properties,
              'data-extended-markdown-self-attributes': JSON.stringify(effective),
            },
          };
          if (node.data.hName === 'span')
            node.data.hProperties = { ...node.data.hProperties, ...domAttributes };
          if (node.type === 'heading')
            node.children = [
              {
                type: 'paragraph',
                position: node.children?.[0]?.position,
                data: {
                  hName: 'span',
                  hProperties: {
                    'data-extended-markdown-heading-attributes': JSON.stringify(effective),
                  },
                },
                children: node.children,
              },
            ];
        }
        node.presentation = {
          ...node.presentation,
          attributes: effective,
          hidden: node.presentation?.hidden ?? [],
        };
      }
    }
    if (!literal.has(node.type)) node.children?.forEach(apply);
  };
  apply(root);
}

/** Keep the native fenced-code parser and processors; adjust only the info attributes. */
export function withCodeAttributes(original: Function) {
  const tokenizer = function (
    this: InlineParser,
    eat: Eat,
    source: string,
    silent?: boolean,
  ): NativeNode | boolean | undefined {
    const node = Reflect.apply(original, this, [eat, source, silent]) as
      NativeNode | boolean | undefined;
    if (!node || typeof node === 'boolean') return node;
    const opening = /^ {0,3}(?:`{3,}|~{3,})([^\n]*)/.exec(source);
    const info = opening?.[1] ?? '',
      at = info.indexOf('{'),
      end = attributeEnd(info, at);
    if (at < 0 || !end || info.slice(end).trim()) return node;
    const parsed = parseAttributes(info.slice(at, end));
    if (!parsed) return node;
    const values = { ...parsed };
    if (!info.slice(0, at).trim() && !info.slice(at).startsWith('{:') && values.class) {
      const [language, ...classes] = values.class.split(/\s+/);
      node.lang = language;
      values.class = classes.join(' ');
    }
    const attributes = safeAttributes(values, true);
    if (!attributes) return node;
    if (node.meta) node.meta = node.meta.replace(info.slice(at, end), '').trim();
    const start = advance(
      node.position!.start,
      source.slice(0, opening![0].length - info.length + at),
    );
    const child = { ...node };
    Object.assign(node, {
      type: 'paragraph',
      attributeSources: [
        info.slice(at, end).startsWith('{:')
          ? info.slice(at, end)
          : '{' +
            Object.entries(values)
              .map(([key, value]) => key + '=' + JSON.stringify(value))
              .join(' ') +
            '}',
      ],
      position: node.position,
      data: {
        hName: 'div',
        hProperties: { 'data-extended-markdown-target-attributes': '{}' },
      },
      presentation: { attributes: {}, hidden: [range(start, info.slice(at, end))] },
      children: [child],
    });
    return node;
  };
  Object.assign(tokenizer, original);
  return tokenizer;
}

export function blockAttributes(eat: Eat, source: string, silent?: boolean) {
  let indent = 0;
  while (indent < 3 && source[indent] === ' ') indent++;
  if (source[indent] !== '{') return;
  const end = source.indexOf('\n'),
    line = end < 0 ? source : source.slice(0, end),
    trimmed = line.trim();
  const list = parseAttributeList(trimmed);
  if (!list) {
    if (!/^\{:(?:[\w-]+:|[.#\s])/.test(trimmed)) return;
    if (silent) return true;
    return eat(line)({ type: 'extendedInvalidAttributes', value: line });
  }
  if (silent) return true;
  return eat(line)({
    type: list.definition ? 'extendedAttributeDefinition' : 'extendedBlockAttributes',
    value: trimmed,
  });
}

/** ALDs/IALs terminate native lazy container continuation at their structural indentation. */
export function withAttributeBoundaries(original: Function, kind: 'list' | 'blockquote') {
  const tokenizer = function (this: InlineParser, eat: Eat, source: string, silent?: boolean) {
    const opening = (
      kind === 'blockquote' ? /^ {0,3}>[ \t]?/ : /^ {0,3}(?:[-+*]|[\w#]+[.)])[ \t]+/
    ).exec(source);
    if (!opening) return Reflect.apply(original, this, [eat, source, silent]);
    let from = source.indexOf('\n') + 1;
    while (from > 0 && from < source.length) {
      const end = source.indexOf('\n', from),
        line = source.slice(from, end < 0 ? undefined : end),
        indent = /^ */.exec(line)![0].length;
      if (
        indent <= 3 &&
        (kind === 'blockquote' || indent < opening[0].length) &&
        line.trimStart().startsWith('{:') &&
        parseAttributeList(line.trim())
      ) {
        source = source.slice(0, from);
        break;
      }
      from = end < 0 ? 0 : end + 1;
    }
    return Reflect.apply(original, this, [eat, source, silent]);
  };
  Object.assign(tokenizer, original);
  return tokenizer;
}
