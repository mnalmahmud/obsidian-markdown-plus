import { headingId, headingNumber } from '../../document/headings';
import { referenceId, referenceLabel } from '../../document/references';
import type { ReadingContext, ViewFeature } from '../../view/feature';
import { ownElements } from '../../view/navigation';
import { applyInsertion, insertBlock } from '../../view/insert';

function presentContents({ root, binding, registry, patch, scope, linkTarget }: ReadingContext) {
  const nodes = (selector: string) => ownElements(root, selector);
  for (const collection of nodes('[data-markdown-plus-collection]'))
    if (!collection.id)
      patch.attribute(
        collection,
        'id',
        `markdown-plus-contents-${encodeURIComponent(scope)}-${collection.dataset.markdownPlusCollection}`,
      );
  for (const link of nodes(
    'a[data-markdown-plus-heading-link],a[data-markdown-plus-caption-link]',
  )) {
    const heading =
        link.dataset.markdownPlusHeadingLink === undefined
          ? undefined
          : binding.heading(Number(link.dataset.markdownPlusHeadingLink)),
      target =
        link.dataset.markdownPlusCaptionLink === undefined
          ? undefined
          : binding.document.targets?.get(link.dataset.markdownPlusCaptionLink);
    if (!heading && !target) continue;
    const number =
      heading?.numbers && headingNumber(heading.numbers, heading.context.system, registry);
    const value = heading
      ? (number ? number + ' ' : '') + heading.title
      : referenceLabel(target!, (n) => registry.format(n, target!.context.system).text) +
        '. ' +
        (target!.caption ?? '');
    if (link.firstChild?.nodeType === 3) patch.text(link.firstChild as Text, value);
    const id = heading ? headingId(scope, heading.index) : referenceId(scope, target!.id);
    linkTarget(link, id, heading?.from ?? target!.target);
  }
}

export const contentsView: ViewFeature = {
  name: 'contents',
  present: presentContents,
  load: (host) =>
    host.addCommand({
      id: 'insert-contents',
      name: 'Insert contents list',
      editorCheckCallback: (checking, editor) => {
        if (!host.ready) return false;
        if (checking) return true;
        const model = host.tryAnalyze(editor.getValue());
        if (model)
          applyInsertion(
            editor,
            insertBlock(model, editor.posToOffset(editor.getCursor()), '{{TOC}}'),
          );
        return true;
      },
    }),
};
