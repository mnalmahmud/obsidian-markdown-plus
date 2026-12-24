import { headingId, headingNumber } from '../../document/headings';
import type { ReadingContext, ViewFeature } from '../../view/feature';
import { installOutlineNumbers } from './outline';

function presentHeadings({ root, binding, registry, patch, scope, linkTarget }: ReadingContext) {
  const embed = root.closest('.internal-embed');
  const nodes = (selector: string) =>
    [
      ...(root.matches(selector) ? [root] : []),
      ...root.querySelectorAll<HTMLElement>(selector),
    ].filter((node) => node.closest('.internal-embed') === embed);
  for (const marker of nodes('[data-extended-markdown-heading-target]')) {
    const heading = binding.heading(Number(marker.dataset.extendedMarkdownHeadingTarget));
    if (!heading) continue;
    patch.attribute(marker, 'id', headingId(scope, heading.index));
    if (heading.numbers) {
      const number = marker.ownerDocument.createElement('span');
      number.className = 'extended-markdown-heading-number';
      number.textContent = headingNumber(heading.numbers, heading.context.system, registry) + ' ';
      marker.append(number);
      patch.inserted(number);
    }
  }
  for (const link of nodes('a[data-extended-markdown-heading-reference]')) {
    const heading = binding.heading(Number(link.dataset.extendedMarkdownHeadingReference));
    if (heading) linkTarget(link, headingId(scope, heading.index), heading.from);
  }
}

export const headingsView: ViewFeature = {
  name: 'headings',
  present: presentHeadings,
  load: (host) => {
    const outline = installOutlineNumbers(
      host.app,
      (source) => host.documents.prepare(source),
      host.registry,
      () => host.ready,
    );
    host.register(() => outline.dispose());
  },
};
