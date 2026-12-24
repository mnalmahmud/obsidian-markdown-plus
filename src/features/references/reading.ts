import type { BindGeneratedLink } from '../../rendering/navigation';
import type { RenderBinding } from '../../document/binding';
import type { NumberingRegistry } from '../../core/registry';
import type { PresentationPatch } from '../../rendering/patch';
import { referenceParts, referenceLabel } from './format';
import type { CitationItem } from '../citations/syntax';

/** Per-render anchors preserve native target IDs and isolate repeated embedded notes. */
export function presentReferences(
  root: HTMLElement,
  binding: RenderBinding,
  registry: NumberingRegistry,
  patch: PresentationPatch,
  documentId: string,
  linkTarget: BindGeneratedLink,
  localize = true,
) {
  const embed = root.closest('.internal-embed'),
    id = (name: string) =>
      `extended-markdown-reference-${encodeURIComponent(documentId)}-${encodeURIComponent(name)}`;
  const targets = binding.document.targets;
  if (!targets?.size) return;
  for (const target of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-reference-target]',
  )) {
    if (target.closest('.internal-embed') !== embed) continue;
    const name = target.dataset.extendedMarkdownReferenceTarget!;
    if (!targets.has(name)) continue;
    const anchor = target.ownerDocument.createElement('span');
    anchor.id = id(name);
    target.prepend(anchor);
    patch.inserted(anchor);
    const resolved = targets.get(name)!;
    if (resolved.kind === 'eq' && target.hasAttribute('data-extended-markdown-equation-number')) {
      const number = target.ownerDocument.createElement('span');
      number.className = 'extended-markdown-equation-number';
      number.textContent =
        '(' +
        referenceLabel(
          resolved,
          (value) => registry.format(value, localize ? resolved.context.system : 'latn').text,
        ) +
        ')';
      target.append(number);
      patch.inserted(number);
    }
  }
  for (const original of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-reference-cluster],a[data-extended-markdown-reference]',
  )) {
    if (
      original.closest('.internal-embed') !== embed ||
      (!original.dataset.extendedMarkdownReferenceCluster &&
        original.parentElement?.closest('[data-extended-markdown-reference-cluster]'))
    )
      continue;
    const items = JSON.parse(
      original.dataset.extendedMarkdownReferenceCluster ??
        original.dataset.extendedMarkdownReference!,
    ) as CitationItem[];
    const parts = referenceParts(
      items,
      targets,
      binding.document.referenceOptions ?? {},
      (target, value) => registry.format(value, localize ? target.context!.system : 'latn').text,
    );
    if (!parts.length) continue;
    let cluster = original;
    if (original.tagName === 'A') {
      cluster = original.ownerDocument.createElement('span');
      for (const attribute of [...original.attributes])
        if (!['href', 'target', 'rel', 'data-extended-markdown-reference'].includes(attribute.name))
          cluster.setAttribute(attribute.name, attribute.value);
      cluster.classList.remove('external-link');
      cluster.dataset.extendedMarkdownReferenceCluster = JSON.stringify(items);
      original.replaceWith(cluster);
      const replacement = cluster;
      patch.cleanup(() => {
        if (replacement.parentNode) replacement.replaceWith(original);
      });
    }
    const before = [...cluster.childNodes],
      nodes: Node[] = [];
    for (const part of parts) {
      if (part.separator) nodes.push(cluster.ownerDocument.createTextNode(part.separator));
      const link = cluster.ownerDocument.createElement('a');
      link.textContent = part.text;
      link.dataset.extendedMarkdownReference = JSON.stringify([{ id: part.id }]);
      linkTarget(link, id(part.id), targets.get(part.id)!.target);
      nodes.push(link);
    }
    cluster.replaceChildren(...nodes);
    patch.cleanup(() => {
      if (
        nodes.length === cluster.childNodes.length &&
        nodes.every((node, index) => cluster.childNodes[index] === node)
      )
        cluster.replaceChildren(...before);
    });
  }
}
