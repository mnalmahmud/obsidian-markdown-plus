import { createFrontmatterReader } from '../core/frontmatter';
import { identifyTree } from '../core/identity';
import { installNativeDriver } from '../core/native';
import { nativeSectionHtml, type NativeNode, type NativeSections } from '../core/syntax';
import type { CitationEnvironment } from '../document/citations';
import type { SyntaxContext, SyntaxOptions } from '../document/feature';
import { documentStructure } from '../document/native-document';
import { syntaxFeatures as features } from '../features';
import { restoreNativeLinks, withMarkdownExtensions } from './tokenizers';

/** Runs every feature's steps. Reading View, the editor and PDF export all use this. */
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
      const tree = withMarkdownExtensions(parser, features, parse);
      const yaml = tree.children?.find((node) => node.type === 'yaml')?.value ?? '';
      const context: SyntaxContext = {
        properties: readFrontmatter(yaml) ?? {},
        options: probing ? { smartPunctuation: false } : options(),
        inline: (source, point) =>
          withMarkdownExtensions(parser, features, () => parser.tokenizeInline(source, point)),
      };
      for (const feature of features) feature.group?.(tree, context);
      restoreNativeLinks(tree, parser, features);
      for (const feature of features) feature.attach?.(tree, context);
      capture(tree);
      for (const feature of features) feature.arrange?.(tree, context);
      const resolving = { ...context, citations: citations(tree) };
      for (const feature of features) feature.resolve?.(tree, resolving);
      identifyTree(tree);
      return tree;
    },
    options,
    documentStructure,
  );
  try {
    const html = nativeSectionHtml(invoke(probe));
    if (
      !html.some((section) => /<div lang="ar"/.test(section)) ||
      !html.some((section) => /href="#fn-1"[^>]*>\[?1\b/.test(section)) ||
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
