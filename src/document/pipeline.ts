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
import { applySmartPunctuation } from '../features/typography/native';
import { applyAttributes } from '../features/attributes/native';
import { enhanceTables } from '../features/tables/native';
import { prepareCitations, placeBibliography } from '../features/citations/native';
import type { CitationEnvironment } from '../features/citations/types';
import { resolveExamples } from '../features/lists/examples';
import { documentNavigation, prepareHeadings } from '../features/navigation/native';
import { createFrontmatterReader } from '../core/frontmatter';
import { placeFootnotes } from '../features/footnotes/placement';

export interface SyntaxOptions {
  smartPunctuation: boolean;
}

/** Explicit semantic stages shared by native preview, editor analysis and export. */
export function installNativeSemantics(
  invoke: (source: string) => NativeSections,
  options: () => SyntaxOptions = () => ({ smartPunctuation: false }),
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
      const tree = withMarkdownExtensions(parser, parse);
      groupDivs(tree);
      enhanceTables(tree);
      withMarkdownExtensions(parser, () =>
        prepareFigures(tree, (source, point) => parser.tokenizeInline(source, point)),
      );
      restoreNativeLinks(tree, parser);
      const yaml = tree.children?.find((node) => node.type === 'yaml')?.value ?? '';
      const properties = readFrontmatter(yaml) ?? {};
      applyAttributes(tree);
      prepareFootnotes(tree);
      capture(tree);
      prepareLayouts(tree);
      prepareSubfigures(tree);
      prepareListings(tree);
      const environment = citations(tree);
      prepareHeadings(tree, properties);
      enhanceReferences(tree, new Set(environment?.identifiers), properties);
      documentNavigation(tree, properties);
      if (prepareCitations(tree, environment)) placeBibliography(tree);
      resolveExamples(tree);
      if (!probing && options().smartPunctuation) applySmartPunctuation(tree);
      placeFootnotes(tree);
      identifyTree(tree);
      return tree;
    },
    options,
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
