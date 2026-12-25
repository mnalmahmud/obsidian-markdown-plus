import { NativeCompilation, type ReadStructure } from './native-compilation';
import { discoverNativeAdapter, type NativeTokenizerContext } from './native-adapter';
import { offsetNode } from './positions';
import { nativeSectionHtml, type NativeNode, type NativeSections } from './syntax';

// Native citation token callbacks are parser-owned functions. Preserve those
// callbacks while copying token data; structuredClone cannot clone this protocol.
function copyTokens<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copyTokens) as T;
  if (!value || typeof value !== 'object') return value;
  const copy = {} as T;
  for (const key in value) copy[key] = copyTokens(value[key]);
  return copy;
}

/** Native parsing/compilation mechanics; feature ordering belongs to the document pipeline. */
export function installNativeDriver(
  invoke: (source: string) => NativeSections,
  probe: string,
  transform: (
    parser: NativeTokenizerContext,
    parse: () => NativeNode,
    capture: (tree: NativeNode) => void,
  ) => NativeNode,
  grammar: () => unknown,
  structure: ReadStructure,
  report: (error: unknown) => void = () => {},
) {
  const adapter = discoverNativeAdapter((source = probe) => {
    invoke(source);
  });
  let active = true,
    plain = false;
  const tokens = new Map<string, { tree: NativeNode; bytes: number }>();
  let tokenBytes = 0;
  let registration: readonly unknown[] = [];
  let sourceKey: string | undefined;
  let current: NativeCompilation | undefined;
  let provided: NativeNode | undefined;
  const restore = adapter.hook((parser, parse) => {
    const supplied = provided;
    provided = undefined;
    // The native invocation may replace global options before entering this
    // hook. Key the tokens with this parser's options, not the previous call's.
    const key =
      sourceKey === undefined
        ? undefined
        : JSON.stringify([sourceKey, parser.options ?? adapter.options, grammar()]);
    const tokenize = () => {
      if (key === undefined) return parse();
      const currentRegistration = adapter.registration(parser);
      if (
        currentRegistration.length !== registration.length ||
        currentRegistration.some((value, i) => value !== registration[i])
      ) {
        tokens.clear();
        tokenBytes = 0;
        registration = currentRegistration;
      }
      const known = tokens.get(key);
      if (known) {
        tokens.delete(key);
        tokens.set(key, known);
        return copyTokens(known.tree);
      }
      const tree = parse(),
        copy = copyTokens(tree),
        // A token tree takes about 16 times the space of its source.
        bytes = key.length * 32;
      // A single oversized note can still render without occupying the cache.
      if (bytes <= 8 * 1024 * 1024) {
        while (tokens.size && (tokens.size >= 8 || tokenBytes + bytes > 8 * 1024 * 1024)) {
          const key = tokens.keys().next().value!;
          tokenBytes -= tokens.get(key)!.bytes;
          tokens.delete(key);
        }
        tokens.set(key, { tree: copy, bytes });
        tokenBytes += bytes;
      }
      return tree;
    };
    let tree = supplied;
    try {
      tree ??=
        active && !plain
          ? transform(parser, tokenize, (tree) => current?.sourceParsed(tree))
          : parse();
    } catch (error) {
      if (current) throw error;
      // Obsidian would show an empty page. The note without our syntax is better.
      report(error);
      tree = parse();
    }
    current?.projected(tree);
    return tree;
  });
  const dispose = () => {
    active = false;
    tokens.clear();
    tokenBytes = 0;
    restore();
  };
  const compile = (source: string, parseSections = invoke) => {
    if (!active) throw Error('Native source parser is unavailable');
    const transaction = new NativeCompilation(source, structure),
      previous = current;
    const previousKey = sourceKey;
    current = transaction;
    sourceKey = source;
    try {
      const result = parseSections(transaction.bom ? source.slice(1) : source);
      return { syntax: transaction.finish(result), result };
    } finally {
      current = previous;
      sourceKey = previousKey;
    }
  };
  return {
    get active() {
      return active;
    },
    get options() {
      return adapter.options;
    },
    analyze: (source: string) => compile(source).syntax,
    compile,
    /** Let Obsidian parse without our syntax. */
    plain<T>(parse: () => T): T {
      plain = true;
      try {
        return parse();
      } finally {
        plain = false;
      }
    },
    render: (source: string, root: NativeNode) => {
      provided = JSON.parse(JSON.stringify(root)) as NativeNode;
      const restore = (node: NativeNode) => {
        if (node.renderNode) {
          Object.assign(node, node.renderNode);
          delete node.renderNode;
        }
        if (node.renderChildren) {
          node.children = node.renderChildren;
          delete node.renderChildren;
        }
        node.children?.forEach(restore);
      };
      restore(provided);
      if (source.startsWith('\ufeff')) {
        const shift = (node: NativeNode) => {
          offsetNode(node, -1);
          node.children?.forEach(shift);
        };
        shift(provided);
      }
      try {
        const { syntax, result } = compile(source);
        return { syntax, html: nativeSectionHtml(result).join('') };
      } finally {
        provided = undefined;
      }
    },
    dispose,
  };
}
