import type { NativeNode } from './syntax';

const identityExcluded = new Set([
  'position',
  'fences',
  'hidden',
  'renderChildren',
  'data',
  'id',
  'ordinal',
  'occurrence',
  'identity',
  'numberingEnd',
]);

const hash = { first: 0, second: 0, size: 0 };
function add(text: string): void {
  let { first, second } = hash;
  for (let i = 0; i < text.length; i++) {
    const value = text.charCodeAt(i);
    first = Math.imul(first ^ value, 16777619);
    second = Math.imul(second, 33) ^ value;
  }
  hash.first = Math.imul(first ^ 0xffff, 16777619);
  hash.second = Math.imul(second, 33) ^ 0xffff;
  hash.size += text.length + 1;
}

/**
 * Content identity excludes compiler output and source-location bookkeeping. Each node adds only
 * the identities of its children, so that a whole tree needs one pass.
 */
function nodeIdentity(node: NativeNode, known: Map<NativeNode, string>): string {
  const found = known.get(node);
  if (found) return found;
  const children = node.children?.map((child) => nodeIdentity(child, known));
  Object.assign(hash, { first: 2166136261, second: 5381, size: 0 });
  const visit = (value: unknown): void => {
    if (value === null || typeof value !== 'object') add(typeof value + String(value));
    else {
      add(Array.isArray(value) ? '[' : '{');
      for (const [key, child] of Object.entries(value))
        if (child !== undefined && !identityExcluded.has(key)) {
          add(key);
          visit(value === node && key === 'children' ? children : child);
        }
      add('}');
    }
  };
  visit(node);
  const { first, second, size } = hash;
  const identity =
    [first >>> 0, second >>> 0].map((part) => part.toString(36).padStart(7, '0')).join('-') +
    `-${size.toString(36)}`;
  known.set(node, identity);
  return identity;
}

export function identifyTree(root: NativeNode): void {
  // Properties affect presentation context, not rendered ordinal identities.
  const known = new Map<NativeNode, string>();
  const document = nodeIdentity(
    { ...root, children: root.children?.filter((node) => node.type !== 'yaml') },
    known,
  );
  let list = 0;
  function visit(node: NativeNode) {
    // Only semantic references need document provenance. Plain block HTML must
    // remain identical when unrelated prose changes so native sections recycle.
    const references = (node: NativeNode): boolean =>
      [
        'footnoteReference',
        'inlineFootnote',
        'footnote',
        'extendedCitation',
        'extendedExampleReference',
      ].includes(node.type) ||
      node.data?.hProperties?.['data-extended-markdown-citation'] !== undefined ||
      !!node.data?.hProperties?.['data-extended-markdown-bibliography'] ||
      !!node.citation ||
      !!node.exampleReference ||
      !!node.children?.some(references);
    if (['paragraph', 'heading', 'table', 'blockquote'].includes(node.type) && references(node)) {
      node.data ??= {};
      node.data.hProperties = {
        ...node.data.hProperties,
        'data-extended-markdown-document': document,
      };
    }
    if (node.type === 'list' && node.ordered) {
      node.identity = { document, node: nodeIdentity(node, known), index: list++ };
      node.children?.forEach((item, index) => {
        item.data ??= {};
        item.data.hProperties = {
          ...item.data.hProperties,
          'data-extended-markdown-item': String(index),
          'data-extended-markdown-key': nodeIdentity(item, known),
        };
      });
      node.data ??= {};
      node.data.hProperties = {
        ...node.data.hProperties,
        'data-extended-markdown-document': document,
        'data-extended-markdown-list': String(node.identity.index),
        'data-extended-markdown-key': node.identity.node,
      };
    }
    for (const child of node.children ?? []) visit(child);
  }
  visit(root);
  root.identity = { document, node: document, index: 0 };
}
