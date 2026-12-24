import { headingId, headingNumber } from '../../document/headings';
import { referenceId, referenceLabel } from '../../document/references';
import type { ReadingContext, ViewFeature } from '../../view/feature';
import { applyInsertion, insertBlock } from '../../view/insert';

function presentContents({ root, binding, registry, patch, scope, linkTarget }: ReadingContext) {
  const embed = root.closest('.internal-embed');
  const nodes = (selector: string) =>
    [
      ...(root.matches(selector) ? [root] : []),
      ...root.querySelectorAll<HTMLElement>(selector),
    ].filter((node) => node.closest('.internal-embed') === embed);
  for (const collection of nodes('[data-extended-markdown-collection]'))
    if (!collection.id)
      patch.attribute(
        collection,
        'id',
        `extended-markdown-contents-${encodeURIComponent(scope)}-${collection.dataset.extendedMarkdownCollection}`,
      );
  for (const link of nodes(
    'a[data-extended-markdown-heading-link],a[data-extended-markdown-caption-link]',
  )) {
    const heading =
        link.dataset.extendedMarkdownHeadingLink === undefined
          ? undefined
          : binding.heading(Number(link.dataset.extendedMarkdownHeadingLink)),
      target =
        link.dataset.extendedMarkdownCaptionLink === undefined
          ? undefined
          : binding.document.targets?.get(link.dataset.extendedMarkdownCaptionLink);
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
