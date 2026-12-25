import { sizeImage, type PresentationPatch } from '../../view/patch';
import { safeAttributes } from '../../document/attributes';
import type { ViewFeature } from '../../view/feature';

const views = '.markdown-preview-view, .cm-editor';

const isImage = (element: Element): element is HTMLElement =>
  element.matches('img, .internal-embed');

/** A sibling marker survives both native block images and inline image wrappers. */
function previousImage(marker: HTMLElement, root: HTMLElement): HTMLElement | undefined {
  let current: Node | null = marker;
  while (current && current !== root) {
    const previous: Node | null = current.previousSibling;
    if (previous) {
      if (previous.nodeType === 3 && !previous.textContent?.trim()) {
        current = previous;
        continue;
      }
      const element = previous as Element;
      return previous.nodeType === 1 && isImage(element) ? element : undefined;
    }
    current = current.parentNode;
  }
}

/** Native heading compilation owns its anchor data; enhance the completed heading. */
function presentAttributes(root: HTMLElement, patch: PresentationPatch): void {
  const selector =
    'span[data-markdown-plus-heading-attributes], [data-markdown-plus-target-attributes], [data-markdown-plus-self-attributes], [data-markdown-plus-previous-attributes]';
  for (const span of [
    ...(root.matches(selector) ? [root] : []),
    ...root.querySelectorAll<HTMLElement>(selector),
  ]) {
    if (span.closest('.internal-embed') !== root.closest('.internal-embed')) continue;
    const heading = span.dataset.markdownPlusPreviousAttributes
      ? previousImage(span, root)
      : span.dataset.markdownPlusSelfAttributes
        ? span
        : span.dataset.markdownPlusHeadingAttributes
          ? span.parentElement
          : span.firstElementChild;
    if (
      !heading ||
      (span.dataset.markdownPlusHeadingAttributes && !/^H[1-6]$/.test(heading.tagName))
    )
      continue;
    let value: unknown;
    try {
      value = JSON.parse(
        (span.dataset.markdownPlusPreviousAttributes ??
          span.dataset.markdownPlusSelfAttributes ??
          span.dataset.markdownPlusHeadingAttributes ??
          span.dataset.markdownPlusTargetAttributes)!,
      );
    } catch {
      continue;
    }
    if (
      !value ||
      typeof value !== 'object' ||
      Object.values(value).some((v) => typeof v !== 'string')
    )
      continue;
    const attributes = safeAttributes(
      Object.fromEntries(
        Object.entries(value).map(([key, v]) => [key === 'className' ? 'class' : key, v as string]),
      ),
      true,
    );
    for (const [key, v] of Object.entries(attributes ?? {})) {
      if (['hidden', 'number', 'label'].includes(key)) continue; // Semantic controls, not DOM attributes.
      const name = key === 'className' ? 'class' : key;
      if (name === 'id' && (/^H[1-6]$/.test(heading.tagName) || (heading.id && heading.id !== v)))
        continue;
      if (name === 'id') {
        const holders = (within: ParentNode) => [
          ...within.querySelectorAll('[id=' + JSON.stringify(v) + ']'),
        ];
        // Obsidian keeps a note's other views in the page, and each may hold its own copy.
        const view = heading.closest(views);
        const taken = (element: Element) => {
          const other = element.closest(views);
          return element !== heading && (!other || other === view);
        };
        if ([...holders(heading.ownerDocument), ...holders(root)].some(taken)) continue;
      }
      if (name === 'width' && isImage(heading)) {
        sizeImage(patch, heading, v);
        continue;
      }
      patch.attribute(
        heading,
        name,
        name === 'class' ? [...new Set([...heading.classList, ...v.split(/\s+/)])].join(' ') : v,
      );
    }
  }
}

export const attributesView: ViewFeature = {
  name: 'attributes',
  present: ({ root, patch }) => presentAttributes(root, patch),
};
