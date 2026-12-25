import type { NumberingRegistry } from '../core/registry';

/** Checks font loading, not glyph coverage. Never changes fonts or exporter settings. */
export class RenderingCapabilities {
  constructor(private registry: NumberingRegistry) {}
  async inspect(root: HTMLElement): Promise<void> {
    const document = root.ownerDocument;
    const systems = new Set(
      [root, ...root.querySelectorAll<HTMLElement>('[data-markdown-plus-system]')]
        .map((node) => node.dataset.markdownPlusSystem)
        .filter((value): value is string => !!value),
    );
    // Reading the style forces a layout, and most sections have no such numerals.
    if (!systems.size || !document.fonts) return;
    if (document.fonts.status === 'loading') await document.fonts.ready;
    const computed = document.defaultView?.getComputedStyle(root);
    if (!computed?.fontSize || !computed.fontFamily) return;
    const font = `${computed.fontSize} ${computed.fontFamily}`;
    for (const system of systems) {
      try {
        if (!document.fonts.check(font, this.registry.preview(12, system).text))
          this.registry.diagnostics.add(
            `Font loading is unavailable for ${system}; Unicode is retained. Check glyph coverage in this view and PDF.`,
          );
      } catch (error) {
        this.registry.diagnostics.add(`Font capability: ${String(error)}`);
      }
    }
  }
}
