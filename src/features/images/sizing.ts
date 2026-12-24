import { PresentationPatch } from '../../rendering/patch';

export interface ImageDimensions {
  width: string;
  height?: string;
}
const dimension = '(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:%|px|rem|em|ch|ex|[sld]?v[wh]|vmin|vmax)?';
const dimensions = new RegExp(`^(${dimension})(?:x(${dimension}))?$`);
export function imageDimensions(label: string): ImageDimensions | undefined {
  const value = label.slice(label.lastIndexOf('|') + 1).trim(),
    match = dimensions.exec(value);
  if (!match || !match.slice(1).some((s) => s && /[a-z%]$/.test(s))) return;
  const values = match.slice(1).filter((s): s is string => s !== undefined);
  if (values.some((s) => !Number.isFinite(Number.parseFloat(s)) || Number.parseFloat(s) <= 0))
    return;
  const css = (s: string) => (/[a-z%]$/.test(s) ? s : `${s}px`);
  return { width: css(match[1]), height: match[2] && css(match[2]) };
}

/** Enhance only resolved native images; document and PDF embeds remain native. */
export class ImageSizing {
  private readonly applied = new Map<
    HTMLElement,
    { signature: string; patch: PresentationPatch; image: HTMLImageElement }
  >();
  private readonly observer: MutationObserver;
  constructor(
    private readonly root: HTMLElement,
    private readonly enabled: () => boolean,
  ) {
    this.observer = new root.ownerDocument.defaultView!.MutationObserver((changes) => {
      if (changes.some(imageChanged)) this.refresh();
    });
    this.observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['alt', 'src'],
    });
    this.refresh();
  }
  refresh(): void {
    const candidates = [
      ...(this.root.matches('.image-embed') ? [this.root] : []),
      ...this.root.querySelectorAll<HTMLElement>('.image-embed'),
    ];
    const active = new Set<HTMLElement>();
    for (const embed of candidates) {
      const image = embed.querySelector<HTMLImageElement>('img'),
        size = this.enabled() && imageDimensions(embed.getAttribute('alt') ?? image?.alt ?? '');
      if (!image || !size) continue;
      active.add(embed);
      const signature = JSON.stringify([size, image.getAttribute('src')]),
        previous = this.applied.get(embed);
      if (previous?.signature === signature && previous.image === image) continue;
      previous?.patch.restore();
      const patch = new PresentationPatch();
      patch.style(embed, 'display', 'inline-block');
      patch.style(embed, 'width', size.width);
      patch.style(embed, 'max-width', '100%');
      const resizable =
        !image.hasAttribute('width') && !!embed.querySelector('.image-resize-corner');
      patch.attribute(image, 'data-extended-markdown-relative-image', resizable ? 'resizable' : '');
      if (resizable) {
        // Obsidian reads its temporary width synchronously at pointerup.
        // Clear that width after the commit or cancellation restores the image.
        const resizing = new embed.ownerDocument.defaultView!.MutationObserver((changes) => {
          if (
            !embed.classList.contains('is-resizing') &&
            changes.some((change) => change.oldValue?.split(/\s+/).includes('is-resizing'))
          )
            image.removeAttribute('width');
        });
        resizing.observe(embed, { attributeFilter: ['class'], attributeOldValue: true });
        patch.cleanup(() => resizing.disconnect());
      }
      patch.style(image, 'height', size.height ?? 'auto');
      this.applied.set(embed, { signature, patch, image });
    }
    for (const [embed, entry] of this.applied)
      if (!active.has(embed)) {
        entry.patch.restore();
        this.applied.delete(embed);
      }
  }
  dispose(): void {
    this.observer.disconnect();
    for (const entry of this.applied.values()) entry.patch.restore();
    this.applied.clear();
  }
}

function imageChanged(change: MutationRecord): boolean {
  if (change.target.nodeType === 1 && (change.target as Element).closest('.image-embed'))
    return true;
  const containsImage = (node: Node) =>
    node.nodeType === 1 &&
    ((node as Element).matches('.image-embed') ||
      !!(node as Element).querySelector('.image-embed'));
  return [...change.addedNodes, ...change.removedNodes].some(containsImage);
}
