import type { NumberingRegistry } from '../core/registry';

/** Checks loading and counter support, not glyph coverage. Never changes fonts or exporter settings. */
export class RenderingCapabilities {
  private documents = new WeakSet<Document>();
  constructor(private registry: NumberingRegistry) {}
  async inspect(root: HTMLElement): Promise<void> {
    const document = root.ownerDocument;
    if (!this.documents.has(document)) {
      this.documents.add(document);
      const style = document.createElement('style');
      style.textContent =
        '@counter-style extended-markdown-capability-probe {system:numeric;symbols:"0" "1"}';
      try {
        document.head.append(style);
        if ((style.sheet?.cssRules[0] as CSSRule & { system?: string })?.system !== 'numeric')
          this.registry.diagnostics.add(
            'This renderer cannot validate generated numeral counters; native fallback remains active.',
          );
      } catch (error) {
        this.registry.diagnostics.add(`Counter-style capability: ${String(error)}`);
      } finally {
        style.remove();
      }
    }
    const systems = new Set(
      [root, ...root.querySelectorAll<HTMLElement>('[data-extended-markdown-system]')]
        .map((node) => node.dataset.extendedMarkdownSystem)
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
