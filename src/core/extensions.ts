import { glossaryDefinition, glossaryReference } from '../features/glossary/native';
import { revisionInline, revisionBlock } from '../features/revisions/native';
import { citationToken } from '../features/citations/native';
import type { NativeNode } from './syntax';
import type { NativeTokenizerContext } from './native-adapter';
import { advancePoint } from './positions';
import { extendedTable, sectionedPipeTable, withTableCaptions } from '../features/tables/native';
import { scripts, abbreviation, nonbreakingSpace } from '../features/typography/native';
import { lineBlock, definitionList } from '../features/blocks/native';
import { defaultFeatures, type FeatureFlags } from './features';
import { divFence } from '../features/containers/native';
import { withFancyLists } from '../features/lists/fancy';
import { exampleList, exampleReference } from '../features/lists/examples';
import { collectionToken } from '../features/navigation/native';
import { substitutionToken } from '../features/substitutions/native';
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
export function restoreNativeLinks(
  root: NativeNode,
  parser: NativeTokenizerContext,
  features: FeatureFlags,
): void {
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
        {
          ...features,
          citations: false,
          crossReferences: false,
          substitutions: false,
          glossaries: false,
        },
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
  parse: () => T,
  features: FeatureFlags = defaultFeatures,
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
    const blocks = {
      ...(features.glossaries ? { extendedGlossaryDefinition: glossaryDefinition } : {}),
      ...(features.navigation ? { extendedCollection: collectionToken } : {}),
      ...(features.revisions ? { extendedRevisionBlock: revisionBlock } : {}),
      ...(features.containers ? { extendedMarkdownDivFence: divFence } : {}),
      ...(features.attributes ? { extendedBlockAttributes: blockAttributes } : {}),
      ...(features.abbreviations ? { extendedAbbreviation: abbreviation } : {}),
      ...(features.lineBlocks ? { extendedLineBlock: lineBlock } : {}),
      ...(features.definitionLists ? { extendedDefinitionList: definitionList } : {}),
      ...(features.exampleLists ? { extendedExampleList: exampleList } : {}),
    };
    target.blockTokenizers = { ...target.blockTokenizers, ...blocks };
    if (features.tables) {
      target.blockTokenizers = {
        ...target.blockTokenizers,
        extendedTable: extendedTable(features.tableSections),
        ...(features.tableSections ? { sectionedPipeTable } : {}),
      };
      if (typeof target.blockTokenizers.paragraph === 'function')
        target.blockTokenizers.paragraph = withTableCaptions(target.blockTokenizers.paragraph);
    }
    if (features.attributes)
      for (const kind of ['list', 'blockquote'] as const)
        if (typeof target.blockTokenizers[kind] === 'function')
          target.blockTokenizers[kind] = withAttributeBoundaries(
            target.blockTokenizers[kind] as Function,
            kind,
          );
    if (features.fancyLists && typeof target.blockTokenizers.list === 'function')
      target.blockTokenizers.list = withFancyLists(target.blockTokenizers.list);
    if (features.attributes && typeof target.blockTokenizers.fencedCode === 'function')
      target.blockTokenizers.fencedCode = withCodeAttributes(target.blockTokenizers.fencedCode);
    const at = target.blockMethods.indexOf('paragraph');
    target.blockMethods = [
      ...target.blockMethods.slice(0, at),
      ...Object.keys(blocks),
      ...target.blockMethods.slice(at),
    ];
    if (features.tables)
      target.blockMethods.splice(
        target.blockMethods.indexOf('thematicBreak'),
        0,
        ...(features.tableSections ? ['sectionedPipeTable'] : []),
        'extendedTable',
      );
    if (features.abbreviations)
      target.interruptParagraph = [['extendedAbbreviation'], ...target.interruptParagraph];
    if (features.attributes)
      target.interruptParagraph = [['extendedBlockAttributes'], ...target.interruptParagraph];
    if (features.containers)
      target.interruptParagraph = [['extendedMarkdownDivFence'], ...target.interruptParagraph];
    if (Array.isArray(target.inlineMethods) && target.inlineTokenizers) {
      target.inlineMethods = [...target.inlineMethods];
      const index = target.inlineMethods.indexOf('reference');
      const added: Record<string, unknown> = {};
      if (features.glossaries) added.extendedGlossaryReference = glossaryReference;
      if (features.substitutions) added.extendedSubstitution = substitutionToken;
      if (features.revisions) added.extendedRevision = revisionInline;
      if (features.attributes)
        Object.assign(added, { extendedSpan: spanToken, extendedAttributes: attributeToken });
      if (features.typography) {
        added.extendedScripts = scripts;
        added.extendedNonbreakingSpace = nonbreakingSpace;
      }
      if (features.exampleLists) added.extendedExampleReference = exampleReference;
      if (features.citations || features.crossReferences) added.extendedCitation = citationToken;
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
