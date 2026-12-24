import type { NativeNode } from '../core/syntax';
import type { NativeTokenizerContext } from '../core/native-adapter';
import { advancePoint } from '../core/positions';
import type { SyntaxFeature } from '../document/feature';

interface BlockParser {
  blockMethods: string[];
  blockTokenizers: Record<string, unknown>;
  interruptParagraph: unknown[];
  inlineMethods?: string[];
  inlineTokenizers?: Record<string, unknown>;
}

/** Native definitions take precedence over spans and citations, including forward definitions. */
export function restoreNativeLinks(
  root: NativeNode,
  parser: NativeTokenizerContext,
  features: readonly SyntaxFeature[],
): void {
  const definitions = new Set<string>();
  const collect = (node: NativeNode) => {
    if (node.type === 'definition' && node.identifier) definitions.add(node.identifier);
    node.children?.forEach(collect);
  };
  collect(root);
  if (!definitions.size) return;
  const others = features.filter((feature) => !feature.yieldsToLinks);
  const visit = (node: NativeNode, withinLink = false): NativeNode => {
    const source = node.referenceSource ?? node.citation?.raw;
    if (!withinLink && source?.startsWith('[') && node.position) {
      const reference = withMarkdownExtensions(parser, others, () =>
        parser.tokenizeInline(source, node.position!.start),
      )[0];
      if (reference?.type === 'linkReference' && definitions.has(reference.identifier!)) {
        const attributes = node.attributeSources,
          position = node.position;
        node = { ...reference, position };
        if (attributes) {
          node.attributeSources = attributes;
          node.presentation = {
            attributes: {},
            hidden: [{ start: advancePoint(position.start, source), end: position.end }],
          };
        }
      }
    }
    if (node.children)
      node.children = node.children.map((child) =>
        visit(child, withinLink || ['link', 'ilink', 'linkReference'].includes(node.type)),
      );
    return node;
  };
  if (root.children) root.children = root.children.map((child) => visit(child));
}

/** Extend only this synchronous parse, using the native block tokenizer protocol. */
export function withMarkdownExtensions<T>(
  parser: object,
  features: readonly SyntaxFeature[],
  parse: () => T,
): T {
  const target = parser as BlockParser,
    keys = [
      'blockMethods',
      'blockTokenizers',
      'interruptParagraph',
      'inlineMethods',
      'inlineTokenizers',
    ] as const,
    descriptors = keys.map((key) => Object.getOwnPropertyDescriptor(target, key));
  if (
    !Array.isArray(target.blockMethods) ||
    !Array.isArray(target.interruptParagraph) ||
    !target.blockMethods.includes('paragraph')
  )
    throw Error('Native block tokenizer registration is unavailable');
  try {
    const added = features.flatMap(({ blocks = {} }) => Object.entries(blocks));
    target.blockTokenizers = {
      ...target.blockTokenizers,
      ...Object.fromEntries(added.map(([name, { tokenize }]) => [name, tokenize])),
    };
    // The last wrapper added to a native tokenizer runs first.
    for (const [name, wrap] of features.flatMap(({ wraps = [] }) => wraps)) {
      const original = target.blockTokenizers[name];
      if (typeof original === 'function') target.blockTokenizers[name] = wrap(original);
    }
    target.blockMethods = [...target.blockMethods];
    for (const [name, { before = 'paragraph' }] of added)
      target.blockMethods.splice(target.blockMethods.indexOf(before), 0, name);
    target.interruptParagraph = [
      ...added.filter(([, block]) => block.interruptsParagraph).map(([name]) => [name]),
      ...target.interruptParagraph,
    ];
    if (Array.isArray(target.inlineMethods) && target.inlineTokenizers) {
      const inlines = Object.assign({}, ...features.map((feature) => feature.inlines));
      const index = target.inlineMethods.indexOf('reference');
      target.inlineMethods = [...target.inlineMethods];
      target.inlineMethods.splice(
        index < 0 ? target.inlineMethods.length - 1 : index,
        0,
        ...Object.keys(inlines),
      );
      target.inlineTokenizers = { ...target.inlineTokenizers, ...inlines };
    }
    return parse();
  } finally {
    keys.forEach((key, index) => {
      const before = descriptors[index];
      if (before) Object.defineProperty(target, key, before);
      else Reflect.deleteProperty(target, key);
    });
  }
}
