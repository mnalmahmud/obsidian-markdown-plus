import type { ReadingContext } from '../../view/feature';
import type { PresentationPatch } from '../../view/patch';
import { referenceId, referenceParts, referenceLabel, targetName } from '../../document/references';
import type { CitationItem } from '../../document/citations';

/** Obsidian reads an equation's source from its HTML and then replaces everything in it. */
function whenMathLoads(math: HTMLElement, patch: PresentationPatch, present: () => void) {
  const observer = new math.ownerDocument.defaultView!.MutationObserver(() => {
    if (!math.classList.contains('is-loaded')) return;
    observer.disconnect();
    present();
  });
  observer.observe(math, { attributeFilter: ['class'] });
  patch.cleanup(() => observer.disconnect());
}

/** Per-render anchors preserve native target IDs and isolate repeated embedded notes. */
export function presentReferences({
  root,
  binding,
  registry,
  patch,
  scope,
  linkTarget,
}: ReadingContext) {
  const embed = root.closest('.internal-embed'),
    id = (name: string) => referenceId(scope, name);
  const targets = binding.document.targets;
  const options = binding.document.referenceOptions ?? {};
  for (const title of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-theorem-title]',
  )) {
    if (title.closest('.internal-embed') !== embed) continue;
    const theorem = (title.closest('h1, h2, h3, h4, h5, h6') ?? title).parentElement,
      target = targets?.get(theorem?.dataset.extendedMarkdownReferenceTarget ?? '');
    let label = title.dataset.extendedMarkdownTheoremTitle!;
    if (target)
      label =
        (options.prefixes?.[target.kind]?.[0] ?? label) +
        ' ' +
        referenceLabel(target, (value) => registry.format(value, target.context.system).text);
    const named = !!title.textContent?.trim(),
      before = title.ownerDocument.createTextNode(label + (named ? ' (' : '')),
      after = title.ownerDocument.createTextNode(named ? ')' : '');
    title.prepend(before);
    title.append(after);
    patch.inserted(before);
    patch.inserted(after);
  }
  if (!targets?.size) return;
  for (const caption of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-caption-label]',
  )) {
    const target = targets.get(caption.dataset.extendedMarkdownCaptionLabel!);
    // A panel already starts with its letter.
    if (!target || target.subfigure || caption.closest('.internal-embed') !== embed) continue;
    const number = caption.ownerDocument.createTextNode(
      targetName(target.id, binding.document, registry) + (caption.textContent?.trim() ? ': ' : ''),
    );
    caption.prepend(number);
    patch.inserted(number);
  }
  for (const target of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-reference-target]',
  )) {
    if (target.closest('.internal-embed') !== embed) continue;
    const name = target.dataset.extendedMarkdownReferenceTarget!;
    if (!targets.has(name)) continue;
    const resolved = targets.get(name)!;
    const present = () => {
      const anchor = target.ownerDocument.createElement('span');
      anchor.id = id(name);
      target.prepend(anchor);
      patch.inserted(anchor);
      if (resolved.kind === 'eq' && target.hasAttribute('data-extended-markdown-equation-number')) {
        const number = target.ownerDocument.createElement('span');
        number.className = 'extended-markdown-equation-number';
        number.textContent =
          '(' +
          referenceLabel(
            resolved,
            (value) => registry.format(value, resolved.context.system).text,
          ) +
          ')';
        target.append(number);
        patch.inserted(number);
      }
    };
    if (target.matches('.math:not(.is-loaded)')) whenMathLoads(target, patch, present);
    else present();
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
      options,
      (target, value) => registry.format(value, target.context!.system).text,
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
