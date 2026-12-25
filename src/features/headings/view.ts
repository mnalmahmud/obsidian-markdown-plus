import { headingId, headingNumber } from '../../document/headings';
import type { ReadingContext, ViewFeature } from '../../view/feature';
import { ownElements } from '../../view/navigation';
import { installOutlineNumbers } from './outline';

function presentHeadings({ root, binding, registry, patch, scope }: ReadingContext) {
  const nodes = (selector: string) => ownElements(root, selector);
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
