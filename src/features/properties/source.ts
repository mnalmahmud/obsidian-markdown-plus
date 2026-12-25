import {
  Document,
  Schema,
  Scalar,
  isAlias,
  isMap,
  isNode,
  isScalar,
  isSeq,
  parseDocument,
  visit,
  type Node,
} from 'yaml';
import { nativeText } from '../../view/native-ui';

export type PropertyPath = (string | number)[];
export type PropertyChange =
  | { type: 'set'; value: unknown; timestamp?: true }
  | { type: 'add'; key?: string; value: unknown }
  | { type: 'remove' }
  | { type: 'rename'; key: string };

const snapshots = new Map<string, ReturnType<typeof parseDocument>>();
const writingSchema = new Schema({ customTags: ['timestamp'] });
// Unchanged numbers retain their original lexeme, including high-precision decimals.
writingSchema.tags = writingSchema.tags.map((tag) => {
  if (!/:(?:int|float|timestamp)$/.test(tag.tag) || !tag.stringify) return tag;
  const stringify = tag.stringify;
  return { ...tag, stringify: (node, ...args) => node.source ?? stringify(node, ...args) };
});
/** Source ranges always refer to the current editor buffer, never MetadataCache. */
export function propertyDocument(source: string) {
  const opening = /^(?:\uFEFF)?---[ \t]*\r?\n/.exec(source);
  if (!opening) throw Error('The note has no YAML Properties');
  const closing = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/gm;
  closing.lastIndex = opening[0].length;
  const end = closing.exec(source);
  if (!end) throw Error('The YAML Properties have no closing delimiter');
  const from = opening[0].length,
    text = source.slice(from, end.index),
    cached = snapshots.get(text),
    document =
      cached ??
      parseDocument(text, {
        keepSourceTokens: true,
        customTags: ['timestamp'],
        intAsBigInt: true,
      });
  if (!cached)
    visit(document, {
      Scalar(_key, node) {
        if (typeof node.value === 'bigint' && Number.isSafeInteger(Number(node.value)))
          node.value = Number(node.value);
      },
    });
  if (!snapshots.has(text) && text.length <= 512 * 1024) {
    if (snapshots.size >= 4) snapshots.delete(snapshots.keys().next().value!);
    snapshots.set(text, document);
  }
  if (document.errors.length || !isMap(document.contents))
    throw Error('Repair the YAML Properties in source before editing them');
  return { document, from, text };
}

/** A single replacement; callers apply it as one undoable editor transaction. */
export function editProperty(source: string, path: PropertyPath, change: PropertyChange) {
  const { document, from, text } = propertyDocument(source);
  let target = path;
  if (change.type === 'remove' || change.type === 'rename') target = path.slice(0, -1);
  const node: unknown = target.length ? document.getIn(target, true) : document.contents;
  if (!isNode(node) || !node.range) throw Error('The property no longer exists');
  if (node.anchor) throw Error('Edit anchored YAML values in source');
  const copy = node.clone();
  if (change.type === 'set') {
    const replacement = change.timestamp
      ? timestampNode(String(change.value))
      : document.createNode(change.value);
    if (
      !change.timestamp &&
      isScalar(copy) &&
      isScalar(replacement) &&
      typeof copy.value === typeof replacement.value
    )
      replacement.type =
        copy.type === 'BLOCK_LITERAL' || copy.type === 'BLOCK_FOLDED' ? 'QUOTE_DOUBLE' : copy.type;
    refuseReused(document, node);
    return replacementEdit(replacement, node, from, text, source);
  }
  if (!isMap(copy) && !isSeq(copy)) throw Error('This property is not a collection');
  const key = path.at(-1);
  if (change.type === 'add') {
    if (isSeq(copy)) copy.add(document.createNode(change.value));
    else {
      if (!change.key)
        throw Error(
          nativeText('properties.msgEmptyPropertyName', 'Property name cannot be empty.'),
        );
      if (hasKey(copy, change.key))
        throw Error(nativeText('properties.msgDuplicatePropertyName', 'Property already exists'));
      copy.add(document.createPair(change.key, change.value));
    }
  } else if (change.type === 'rename') {
    if (!change.key)
      throw Error(nativeText('properties.msgEmptyPropertyName', 'Property name cannot be empty.'));
    if (!isMap(copy) || hasKey(copy, change.key, key))
      throw Error(nativeText('properties.msgDuplicatePropertyName', 'Property already exists'));
    const pair = (node as typeof copy).items.find(
      (pair) => isScalar(pair.key) && pair.key.value === key,
    );
    if (!pair) throw Error('The property no longer exists');
    const replacement = document.createNode(change.key);
    if (isScalar(pair.key) && isScalar(replacement)) replacement.type = pair.key.type;
    if (!isNode(pair.key)) throw Error('The property name is not editable');
    return replacementEdit(replacement, pair.key, from, text, source);
  } else {
    if (key === undefined || !copy.delete(key)) throw Error('The property no longer exists');
    const removed: unknown = document.getIn(path, true);
    if (isNode(removed)) refuseReused(document, removed);
  }
  return replacementEdit(copy, node, from, text, source);
}

/** An alias outside the removed value would break, or silently find another anchor of that name. */
function refuseReused(document: ReturnType<typeof parseDocument>, removed: Node) {
  const dropped = new Set<unknown>();
  let anchored = false;
  visit(removed, {
    Node(_key, node) {
      dropped.add(node);
      if (!isAlias(node) && node.anchor) anchored = true;
    },
  });
  if (!anchored) return;
  visit(document, {
    Alias(_key, alias) {
      if (!dropped.has(alias) && dropped.has(alias.resolve(document)))
        throw Error(`This value is reused elsewhere as *${alias.source}. Edit it in source`);
    },
  });
}

function replacementEdit(
  replacement: Node,
  original: Node,
  offset: number,
  yaml: string,
  source: string,
) {
  let [start, valueEnd, nodeEnd] = original.range!;
  const scalar = isScalar(original);
  if (scalar && (isMap(replacement) || isSeq(replacement))) replacement.flow = true;
  // Scalar comments belong to the existing source, not the replacement value.
  if (scalar) {
    replacement.comment =
      isScalar(original) && (original.type === 'BLOCK_LITERAL' || original.type === 'BLOCK_FOLDED')
        ? original.comment
        : null;
    replacement.commentBefore = null;
  }
  replacement.commentBefore = null;
  // As a block scalar, this text would take in any comment that follows it.
  if (
    isScalar(replacement) &&
    typeof replacement.value === 'string' &&
    /\n|^(?:---|\.\.\.)/.test(replacement.value)
  )
    replacement.type = 'QUOTE_DOUBLE';
  const doc = new Document(replacement, { schema: writingSchema });
  if (original.tag === 'tag:yaml.org,2002:timestamp') {
    const tag = /(?:!!timestamp|!<tag:yaml.org,2002:timestamp>)[ \t]*$/.exec(yaml.slice(0, start));
    if (tag) start = tag.index;
  }
  let insert = doc
    .toString({ lineWidth: 0, doubleQuotedAsJSON: true, verifyAliasOrder: false })
    .replace(/\n$/, '');
  const lineStart = yaml.lastIndexOf('\n', start - 1) + 1,
    prefix = yaml.slice(lineStart, start),
    indent =
      original.srcToken && 'indent' in original.srcToken
        ? original.srcToken.indent
        : /^ */.exec(prefix)![0].length;
  // Dashes may start in the same column as the name of the list. Any other value may not.
  const deeper =
    isSeq(original) && !prefix.trim() && !(isSeq(replacement) && replacement.items.length)
      ? ' '
      : '';
  insert = deeper + insert.replace(/\n/g, '\n' + ' '.repeat(indent) + deeper);
  const end = scalar ? valueEnd : nodeEnd;
  if (yaml.slice(start, end).endsWith('\n')) insert += '\n';
  if (source.includes('\r\n')) insert = insert.replace(/\n/g, '\r\n');
  if (start === valueEnd && /[:-]/.test(yaml[start - 1] ?? '')) insert = ' ' + insert;
  const result = { from: offset + start, to: offset + end, insert };
  const edited = source.slice(0, result.from) + insert + source.slice(result.to);
  propertyDocument(edited); // Never submit a source edit that produces invalid YAML.
  return result;
}

function hasKey(map: import('yaml').YAMLMap, key: string, except?: string | number) {
  return map.items.some(
    (pair) =>
      isScalar(pair.key) &&
      typeof pair.key.value === 'string' &&
      pair.key.value !== except &&
      pair.key.value.toLowerCase() === key.toLowerCase(),
  );
}

function timestampNode(value: string) {
  const parsed = parseDocument(value, { customTags: ['timestamp'] });
  if (
    parsed.errors.length ||
    !isScalar(parsed.contents) ||
    !(parsed.contents.value instanceof Date)
  )
    throw Error('Enter a valid date or date and time');
  const node = new Scalar(parsed.contents.value);
  node.source = value;
  return node;
}
