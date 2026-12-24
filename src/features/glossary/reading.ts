import type { BindGeneratedLink } from '../../rendering/navigation';
import type { RenderBinding } from '../../document/binding';
import type { PresentationPatch } from '../../rendering/patch';
export function presentGlossary(
  root: HTMLElement,
  patch: PresentationPatch,
  scope: string,
  binding: RenderBinding,
  linkTarget: BindGeneratedLink,
) {
  const embed = root.closest('.internal-embed');
  const definitions = new Map(
    binding.document.glossaryDefinitions?.map((definition) => [definition.key, definition]),
  );
  const id = (key: string) =>
    `extended-markdown-glossary-${encodeURIComponent(scope)}-${encodeURIComponent(key)}`;
  for (const target of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-glossary-target]',
  ))
    if (target.closest('.internal-embed') === embed)
      patch.attribute(target, 'id', id(target.dataset.extendedMarkdownGlossaryTarget!));
  for (const link of root.querySelectorAll<HTMLAnchorElement>(
    '[data-extended-markdown-glossary-reference]',
  )) {
    if (link.closest('.internal-embed') !== embed) continue;
    const at = link.dataset.extendedMarkdownGlossaryReference!;
    linkTarget(link, id(at), definitions.get(at)?.from);
  }
}
