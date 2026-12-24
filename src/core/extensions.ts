import { revisionInline, revisionBlock } from '../features/revisions/native';
import { citationToken } from '../features/citations/native';
import type { NativeNode } from './syntax';
import type { NativeTokenizerContext } from './native-adapter';
import { advancePoint } from './positions';
import { extendedTable, withTableCaptions } from '../features/tables/native';
import { scripts, nonbreakingSpace } from '../features/typography/native';
import { lineBlock, definitionList } from '../features/blocks/native';
import { divFence } from '../features/containers/native';
import { withFancyLists } from '../features/lists/fancy';
import { exampleList, exampleReference } from '../features/lists/examples';
import { collectionToken } from '../features/navigation/native';
import {
  attributeToken,
  spanToken,
  withCodeAttributes,
  blockAttributes,
  withAttributeBoundaries,
} from '../features/attributes/native';

interface BlockParser {
  blockMethods: string[];
  blockTokenizers: Record<string, unknown>;
  interruptParagraph: unknown[];
  inlineMethods?: string[];
  inlineTokenizers?: Record<string, unknown>;
}

/** Native definitions take precedence over spans and citations, including forward definitions. */
export function restoreNativeLinks(root: NativeNode, parser: NativeTokenizerContext): void {
  const definitions = new Set<string>();
  const collect = (node: NativeNode) => {
    if (node.type === 'definition' && node.identifier) definitions.add(node.identifier);
    node.children?.forEach(collect);
  };
  collect(root);
  if (!definitions.size) return;
  const visit = (node: NativeNode, withinLink = false): NativeNode => {
    const source = node.referenceSource ?? node.citation?.raw;
    if (!withinLink && source?.startsWith('[') && node.position) {
      const reference = withMarkdownExtensions(
        parser,
        () => parser.tokenizeInline(source, node.position!.start),
        false,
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
export function withMarkdownExtensions<T>(parser: object, parse: () => T, citations = true): T {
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
    const blocks = {
      extendedCollection: collectionToken,
      extendedRevisionBlock: revisionBlock,
      extendedMarkdownDivFence: divFence,
      extendedBlockAttributes: blockAttributes,
      extendedLineBlock: lineBlock,
      extendedDefinitionList: definitionList,
      extendedExampleList: exampleList,
    };

    target.blockTokenizers = { ...target.blockTokenizers, ...blocks, extendedTable };
    // The last wrapper added to a native tokenizer runs first.
    for (const [name, wrap] of [
      ['paragraph', withTableCaptions],
      ['list', (original: Function) => withAttributeBoundaries(original, 'list')],
      ['blockquote', (original: Function) => withAttributeBoundaries(original, 'blockquote')],
      ['list', withFancyLists],
      ['fencedCode', withCodeAttributes],
    ] as const) {
      const original = target.blockTokenizers[name];
      if (typeof original === 'function') target.blockTokenizers[name] = wrap(original);
    }
    const at = target.blockMethods.indexOf('paragraph');
    target.blockMethods = [
      ...target.blockMethods.slice(0, at),
      ...Object.keys(blocks),
      ...target.blockMethods.slice(at),
    ];
    target.blockMethods.splice(target.blockMethods.indexOf('thematicBreak'), 0, 'extendedTable');
    target.interruptParagraph = [
      ['extendedMarkdownDivFence'],
      ['extendedBlockAttributes'],
      ...target.interruptParagraph,
    ];
    if (Array.isArray(target.inlineMethods) && target.inlineTokenizers) {
      const added = {
        extendedRevision: revisionInline,
        extendedSpan: spanToken,
        extendedAttributes: attributeToken,
        extendedScripts: scripts,
        extendedNonbreakingSpace: nonbreakingSpace,
        extendedExampleReference: exampleReference,
        ...(citations ? { extendedCitation: citationToken } : {}),
      };
      const index = target.inlineMethods.indexOf('reference');
      target.inlineMethods = [...target.inlineMethods];
      target.inlineMethods.splice(
        index < 0 ? target.inlineMethods.length - 1 : index,
        0,
        ...Object.keys(added),
      );
      target.inlineTokenizers = { ...target.inlineTokenizers, ...added };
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
