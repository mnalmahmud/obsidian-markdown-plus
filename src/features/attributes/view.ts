import type { PresentationPatch } from '../../view/patch';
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
      return previous.nodeType === 1 && (previous as Element).matches('img, .internal-embed')
        ? (previous as HTMLElement)
        : undefined;
    }
    current = current.parentNode;
  }
}

/** Native heading compilation owns its anchor data; enhance the completed heading. */
function presentAttributes(root: HTMLElement, patch: PresentationPatch): void {
  const selector =
    'span[data-extended-markdown-heading-attributes], [data-extended-markdown-target-attributes], [data-extended-markdown-self-attributes], [data-extended-markdown-previous-attributes]';
  for (const span of [
    ...(root.matches(selector) ? [root] : []),
    ...root.querySelectorAll<HTMLElement>(selector),
  ]) {
    if (span.closest('.internal-embed') !== root.closest('.internal-embed')) continue;
    const heading = span.dataset.extendedMarkdownPreviousAttributes
      ? previousImage(span, root)
      : span.dataset.extendedMarkdownSelfAttributes
        ? span
        : span.dataset.extendedMarkdownHeadingAttributes
          ? span.parentElement
          : span.firstElementChild;
    if (
      !heading ||
      (span.dataset.extendedMarkdownHeadingAttributes && !/^H[1-6]$/.test(heading.tagName))
    )
      continue;
    let value: unknown;
    try {
      value = JSON.parse(
        (span.dataset.extendedMarkdownPreviousAttributes ??
          span.dataset.extendedMarkdownSelfAttributes ??
          span.dataset.extendedMarkdownHeadingAttributes ??
          span.dataset.extendedMarkdownTargetAttributes)!,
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
        const holders = (within: ParentNode) =>
          [...within.querySelectorAll('[id]')].filter((element) => element.id === v);
        // Obsidian keeps a note's other views in the page, and each may hold its own copy.
        const view = heading.closest(views);
        const taken = (element: Element) =>
          element !== heading &&
          (element.closest(views) === view ||
            !element.hasAttribute('data-extended-markdown-self-attributes'));
        if ([...holders(heading.ownerDocument), ...holders(root)].some(taken)) continue;
      }
      if (name === 'width' && isImage(heading)) {
        // Obsidian's image wrapper ignores a width attribute.
        patch.style(heading, 'display', 'inline-block');
        patch.style(heading, 'width', v);
        patch.style(heading, 'max-width', '100%');
        patch.attribute(heading, 'data-extended-markdown-image-width', '');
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
