import type { BindGeneratedLink } from '../../rendering/navigation';
import type { RenderBinding } from '../../document/binding';
import type { NumberingRegistry } from '../../core/registry';
import type { PresentationPatch } from '../../rendering/patch';
import { referenceLabel } from '../references/format';
import { headingNumber } from './format';

const scopes = new WeakMap<Element, number>();
let nextScope = 0;
/** Sections share a scope; repeated embeds and panes receive separate generated identities. */
export function navigationScope(root: HTMLElement, documentId: string): string {
  const scope =
    root.closest('.internal-embed,.markdown-preview-view,.markdown-source-view,.print') ?? root;
  if (!scopes.has(scope)) scopes.set(scope, ++nextScope);
  return documentId + '-' + scopes.get(scope);
}
export function presentNavigation(
  root: HTMLElement,
  binding: RenderBinding,
  registry: NumberingRegistry,
  patch: PresentationPatch,
  scope: string,
  linkTarget: BindGeneratedLink,
  localize = true,
) {
  const embed = root.closest('.internal-embed');
  const nodes = (selector: string) =>
    [
      ...(root.matches(selector) ? [root] : []),
      ...root.querySelectorAll<HTMLElement>(selector),
    ].filter((node) => node.closest('.internal-embed') === embed);
  const headingId = (index: number) =>
    `extended-markdown-heading-${encodeURIComponent(scope)}-${index}`;
  for (const property of nodes('[data-extended-markdown-property]')) {
    const value = property.dataset.extendedMarkdownProperty!;
    const child = property.firstChild;
    if (child?.nodeType === 3) patch.text(child as Text, value);
  }
  for (const marker of nodes('[data-extended-markdown-heading-target]')) {
    const heading = binding.heading(Number(marker.dataset.extendedMarkdownHeadingTarget));
    if (!heading) continue;
    patch.attribute(marker, 'id', headingId(heading.index));
    if (heading.numbers) {
      const number = marker.ownerDocument.createElement('span');
      number.className = 'extended-markdown-heading-number';
      number.textContent =
        headingNumber(heading.numbers, localize ? heading.context.system : 'latn', registry) + ' ';
      marker.append(number);
      patch.inserted(number);
    }
  }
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
      heading?.numbers &&
      headingNumber(heading.numbers, localize ? heading.context.system : 'latn', registry);
    const value = heading
      ? (number ? number + ' ' : '') + heading.title
      : referenceLabel(
          target!,
          (n) => registry.format(n, localize ? target!.context.system : 'latn').text,
        ) +
        '. ' +
        (target!.caption ?? '');
    if (link.firstChild?.nodeType === 3) patch.text(link.firstChild as Text, value);
    const id = heading
      ? headingId(heading.index)
      : `extended-markdown-reference-${encodeURIComponent(scope)}-${encodeURIComponent(target!.id)}`;
    linkTarget(link, id, heading?.from ?? target!.target);
  }
}
