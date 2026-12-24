// Installed once in the disposable Obsidian renderer.
export function installPageHelpers() {
  const refs =
    ':is(a.footnote-link:not(.footnote-backref), .footnote-ref a, a[data-footnote-id^="fnref-"])';
  const defs = ':is(.footnotes > ol > li, li[data-footnote-id^="fn-"])';
  const previews = new WeakMap();
  const all = (root, selector) => {
    const sections = previews.get(root)?.sections;
    return sections?.length
      ? [
          ...new Set(
            sections.flatMap(({ el }) => [
              ...(el.matches(selector) ? [el] : []),
              ...el.querySelectorAll(selector),
            ]),
          ),
        ]
      : [...root.querySelectorAll(selector)];
  };
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const wait = async (description, check) => {
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const result = await check();
      if (result) return result;
      await pause(50);
    }
    throw Error('Timed out waiting for ' + description);
  };
  const open = async (file, mode = 'reading', leaf = app.workspace.activeLeaf) => {
    await leaf.setViewState({
      type: 'markdown',
      state: { file, mode: mode === 'reading' ? 'preview' : 'source', source: mode === 'source' },
    });
    await app.workspace.revealLeaf(leaf);
    if (mode === 'reading') {
      const renderer = leaf.view.previewMode.renderer;
      await new Promise((resolve) => renderer.onRendered(resolve));
      for (const section of renderer.sections) await renderer.showSection(section);
      previews.set(leaf.view.previewMode.containerEl, renderer);
    }
    return leaf.view;
  };
  const reading = (view) => view.previewMode.containerEl;
  const editor = (view) => view.editor.cm.contentDOM;
  const targets = (root) =>
    new Map(
      all(root, '[data-footnote-id], [id^="fn-"], [id^="fnref-"]').map((node) => [
        node.dataset.footnoteId ?? node.id,
        node,
      ]),
    );
  // Obsidian 1.16 dropped the brackets around footnote numbers.
  const labels = (root, selector = refs) =>
    all(root, selector).map((link) => link.textContent.replace(/^\[|\]$/g, ''));
  const inView = (root, node) => {
    if (!node?.isConnected) return false;
    const outer = root.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    return rect.height > 0 && rect.top < outer.bottom && rect.bottom > outer.top;
  };
  window.nativeTest = { all, wait, open, reading, editor, targets, labels, refs, defs, inView };
}
