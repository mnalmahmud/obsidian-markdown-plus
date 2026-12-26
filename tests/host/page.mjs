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
  /** What the note shows, in either view. */
  const page = (view) => (view.getMode() === 'preview' ? reading(view) : editor(view));
  const hoverLink = (view, target, linktext, sourcePath) => {
    const { x, y } = target.getBoundingClientRect();
    app.workspace.trigger('hover-link', {
      event: new MouseEvent('mouseover', {
        bubbles: true,
        ctrlKey: true,
        metaKey: true,
        clientX: x + 1,
        clientY: y + 1,
      }),
      source: 'preview',
      hoverParent: view,
      targetEl: target,
      linktext,
      sourcePath,
    });
  };
  /** What the editor suggests at the cursor, and the list that shows it. */
  const suggest = async (editor, file, at = editor.getCursor()) => {
    const list = app.workspace.editorSuggest.suggests.find((s) => s.onTrigger(at, editor, file));
    list.context = { ...list.onTrigger(at, editor, file), editor, file };
    return { list, items: await list.getSuggestions(list.context) };
  };
  /** What one check leaves open would cover the note in the next one. */
  const closePopups = () =>
    wait('the open menus, dialogs and previews to close', () => {
      const popups = document.querySelectorAll(
        '.modal-container, .menu, .hover-popover, .suggestion-container',
      );
      app.workspace.iterateAllLeaves(({ view }) => view.hoverPopover?.hide());
      for (const popup of popups) {
        popup.querySelector('.modal-close-button')?.click();
        for (const node of [popup, document.body])
          node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
      return !popups.length;
    });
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
  /** Obsidian 1.9 loses the last text when a note closes while an older save still runs. */
  const restore = async (view, source) => {
    const { path } = view.file;
    const { cm } = view.editor;
    // Without filters, or Obsidian's smart lists give the restored list items new numbers.
    if (view.editor.getValue() !== source)
      cm.dispatch({ changes: { from: 0, to: cm.state.doc.length, insert: source }, filter: false });
    await wait(`the restored ${path} on disk`, async () => {
      await view.save();
      return (await app.vault.adapter.read(path)) === source;
    });
  };
  window.nativeTest = {
    all,
    wait,
    restore,
    open,
    reading,
    editor,
    page,
    hoverLink,
    suggest,
    closePopups,
    targets,
    labels,
    refs,
    defs,
    inView,
  };
}
