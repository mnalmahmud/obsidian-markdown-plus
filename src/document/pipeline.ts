import { resolveGlossary } from '../features/glossary/native';
import { prepareLayouts } from '../features/containers/layout';
import { installNativeDriver } from '../core/native';
import { nativeSectionHtml, type NativeNode, type NativeSections } from '../core/syntax';
import { prepareFootnotes } from '../features/footnotes/native';
import {
  enhanceReferences,
  prepareFigures,
  prepareListings,
  prepareSubfigures,
} from '../features/references/native';
import { identifyTree } from '../core/identity';
import { withMarkdownExtensions, restoreNativeLinks } from '../core/extensions';
import { groupDivs } from '../features/containers/native';
import { defaultFeatures, type FeatureFlags } from '../core/features';
import { applySmartPunctuation } from '../features/typography/native';
import { applyAttributes } from '../features/attributes/native';
import { enhanceTables } from '../features/tables/native';
import { prepareCitations, placeBibliography } from '../features/citations/native';
import type { CitationEnvironment } from '../features/citations/types';
import { resolveExamples } from '../features/lists/examples';
import { documentNavigation, prepareHeadings } from '../features/navigation/native';
import { substituteProperties } from '../features/substitutions/native';
import { createFrontmatterReader } from '../core/frontmatter';
import { placeFootnotes } from '../features/footnotes/placement';

/** Explicit semantic stages shared by native preview, editor analysis and export. */
export function installNativeSemantics(
  invoke: (source: string) => NativeSections,
  features: () => FeatureFlags = () => defaultFeatures,
  citations: (tree: NativeNode) => CitationEnvironment | undefined = () => undefined,
  readFrontmatter = createFrontmatterReader(),
) {
  const probe =
    '::: {lang=ar}\n\n[Probe][^x]. %% Hidden[^hidden] %%\n\n:::\n\n[^x]: Note.\n[^hidden]: Hidden.';
  let probing = true;
  const driver = installNativeDriver(
    invoke,
    probe,
    (parser, parse, capture) => {
      const flags = probing ? defaultFeatures : features();
      const tree = withMarkdownExtensions(parser, parse, flags);
      if (flags.containers) groupDivs(tree);
      if (flags.tables) enhanceTables(tree);
      if (flags.figures)
        withMarkdownExtensions(
          parser,
          () => prepareFigures(tree, (source, point) => parser.tokenizeInline(source, point)),
          flags,
        );
      if (flags.attributes || flags.citations || flags.crossReferences || flags.glossaries)
        restoreNativeLinks(tree, parser, flags);
      const yaml = tree.children?.find((node) => node.type === 'yaml')?.value ?? '';
      const properties =
        flags.substitutions ||
        flags.navigation ||
        flags.crossReferences ||
        flags.figures ||
        flags.codeLines
          ? (readFrontmatter(yaml) ?? {})
          : {};
      if (flags.substitutions) substituteProperties(tree, properties);
      if (flags.attributes) applyAttributes(tree, flags.navigation, flags.footnotes);
      if (flags.localization || flags.footnotes) prepareFootnotes(tree);
      capture(tree);
      if (flags.containers) prepareLayouts(tree);
      if (flags.glossaries) resolveGlossary(tree);
      if (flags.figures && flags.crossReferences) prepareSubfigures(tree);
      if (flags.crossReferences) prepareListings(tree);
      const environment = flags.citations ? citations(tree) : undefined;
      if (flags.navigation || flags.crossReferences) prepareHeadings(tree, properties);
      if (flags.figures || flags.crossReferences || flags.codeLines)
        enhanceReferences(tree, flags, new Set(environment?.identifiers), properties);
      if (flags.navigation) documentNavigation(tree, properties);
      const bibliography = flags.citations && prepareCitations(tree, environment);
      if (bibliography) placeBibliography(tree);
      if (flags.exampleLists) resolveExamples(tree);
      if (flags.smartPunctuation) applySmartPunctuation(tree);
      if (flags.footnotes) placeFootnotes(tree);
      identifyTree(tree);
      return tree;
    },
    features,
  );
  try {
    const html = nativeSectionHtml(invoke(probe));
    if (
      !html.some((section) => /<div lang="ar"/.test(section)) ||
      !html.some((section) => /href="#fn-1"[^>]*>\[1\]/.test(section)) ||
      html.some((section) => /data-footnote-id="fn-2"/.test(section))
    )
      throw Error('Native AST hook failed its numbering capability check');
  } catch (error) {
    driver.dispose();
    throw error;
  } finally {
    probing = false;
  }
  return driver;
}
