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

/** Content identity excludes compiler output and source-location bookkeeping. */
export function nodeIdentity(node: NativeNode): string {
  const text = JSON.stringify(node, (key, value) =>
    identityExcluded.has(key) ? undefined : value,
  );
  let first = 2166136261,
    second = 5381;
  for (let i = 0; i < text.length; i++) {
    const value = text.charCodeAt(i);
    first = Math.imul(first ^ value, 16777619);
    second = Math.imul(second, 33) ^ value;
  }
  return `${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}-${text.length.toString(36)}`;
}

export function identifyTree(root: NativeNode): void {
  // Properties affect presentation context, not rendered ordinal identities.
  const document = nodeIdentity({
    ...root,
    children: root.children?.filter((node) => node.type !== 'yaml'),
  });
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
      node.identity = { document, node: nodeIdentity(node), index: list++ };
      node.children?.forEach((item, index) => {
        item.data ??= {};
        item.data.hProperties = {
          ...item.data.hProperties,
          'data-extended-markdown-item': String(index),
          'data-extended-markdown-key': nodeIdentity(item),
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
