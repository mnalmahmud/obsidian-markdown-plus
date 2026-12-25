import assert from 'node:assert/strict';

export async function properties() {
  const { open, wait, reading } = nativeTest;
  const view = await open('properties.md', 'live');
  const editor = view.editor;
  const source = editor.getValue();
  const changed = source.replace("'Alice'", "'Alicia'");
  const input = (root) =>
    root.querySelector('.markdown-plus-property-tree [contenteditable][aria-label="name"]');
  const update = (el) => {
    el.focus();
    el.textContent = 'Alicia';
    el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
  };
  try {
    const pane = app.workspace.getLeaf('split', 'vertical');
    let live;
    try {
      const second = await open('properties.md', 'reading', pane);
      reading(second).scrollTop = 0;
      await wait('the second pane’s Properties input', () => input(second.containerEl));
      // Obsidian takes the properties off the page while a pane loads and while they are scrolled away.
      const properties = second.metadataEditor.containerEl;
      const place = document.createComment('');
      properties.replaceWith(place);
      app.workspace.trigger('layout-change');
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      place.replaceWith(properties);
      if (!input(second.containerEl)) throw Error('A layout change emptied the nested Properties');
      app.workspace.setActiveLeaf(view.leaf);
      update(await wait('the Live Preview Properties input', () => input(view.containerEl)));
      await wait('a source edit from the Properties widget', () => editor.getValue() !== source);
      live = editor.getValue() === changed;
      const valuesMatch = (value) =>
        [view.containerEl, second.containerEl].every((root) => input(root)?.textContent === value);
      await wait('the updated nested value in both panes', () => valuesMatch('Alicia'));
      editor.undo();
      await wait('Properties undo', () => editor.getValue() === source);
      await wait('the restored nested value in both panes', () => valuesMatch('Alice'));
    } finally {
      pane.detach();
    }
    const tree = await wait('the native value widgets', () =>
      view.containerEl.querySelector('.markdown-plus-property-tree:has([aria-label="since"])'),
    );
    if (
      !tree.querySelector('input[type="checkbox"][aria-label="active"]')?.checked ||
      tree.querySelectorAll('[data-property-type="multitext"] .multi-select-pill').length !== 2
    )
      throw Error('Expected Obsidian checkbox and list controls inside the nested property');
    if (
      !tree.querySelector('[contenteditable][aria-label="date-as-text"]') ||
      !tree.querySelector(
        `[data-nested-path='${JSON.stringify(['author', 'repeated'])}'] .markdown-plus-property-toggle`,
      ) ||
      tree.querySelector('[aria-label="exact-id"]') ||
      !tree.textContent.includes('9007199254740993')
    )
      throw Error(
        'Native type inference must preserve quoted dates, duplicate values, and large integers',
      );
    // Obsidian 1.16 replaced the date input with a group of parts, which accepts a pasted date.
    const date = tree.querySelector('[aria-label="since"]');
    const parts = date.querySelectorAll('[contenteditable]');
    const part = (type) =>
      date.querySelector(`[data-segment-type="${type}"]`)?.getAttribute('aria-valuenow');
    const shown = date.value ?? ['year', 'month', 'day'].map(part).join('-');
    if (shown !== (parts.length ? '2026-1-8' : '2026-01-08'))
      throw Error('Expected the native date widget to retain the date');
    const owner = tree.closest('.markdown-plus-property-owner');
    const row =
      input(tree)?.closest('[data-nested-path]') ?? tree.querySelector('[data-nested-path]');
    const key = (key) =>
      document.activeElement.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    owner.focus();
    key('Tab');
    if (document.activeElement !== row) throw Error('Tab skipped the nested Properties');
    key('ArrowRight');
    if (document.activeElement.getAttribute('aria-label') !== 'name')
      throw Error('Right arrow did not focus the nested value');
    key('Escape');
    if (document.activeElement !== row) throw Error('Escape did not focus the nested row');
    key('ArrowDown');
    if (!document.activeElement.dataset.nestedPath?.includes('contacts'))
      throw Error('Down arrow skipped the next nested row');
    tree.querySelector('[aria-label="Property type for name"]').click();
    const menuItem = (title) =>
      [...document.querySelectorAll('.menu-item')].find(
        (item) => item.textContent.trim() === title,
      );
    const checkNestedOrder = (item) => {
      if (
        item.previousElementSibling?.textContent.trim() !== 'List' ||
        item.nextElementSibling?.textContent.trim() !== 'Number'
      )
        throw Error('Expected List, Nested, Number in the Properties type menu');
    };
    const nestedMenu = await wait('the nested Property type submenu', () =>
      menuItem('Property type'),
    );
    for (const title of ['Cut', 'Copy', 'Paste', 'Remove'])
      if (!menuItem(title)) throw Error('Missing nested Properties menu item: ' + title);
    nestedMenu.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    nestedMenu.click();
    await wait('Automatic in the nested Property type submenu', () => menuItem('Automatic'));
    const textType = await wait('Text in the nested Property type submenu', () => menuItem('Text'));
    textType.click();
    await wait('the nested Properties menu to close', () => !document.querySelector('.menu'));
    if (editor.getValue() !== source) throw Error('Selecting the current nested type changed YAML');
    if (parts.length) {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', '2026-05-03');
      parts[0].focus();
      parts[0].dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
      // Obsidian calls this when it leaves the note, and throws if a control lacks it.
      view.metadataEditor.finishPendingEdits();
    } else {
      date.focus();
      date.value = '2026-05-03';
      date.dispatchEvent(new Event('input', { bubbles: true }));
      date.blur();
    }
    await wait(
      'the native date edit',
      () => editor.getValue() === source.replace('2026-01-08', '2026-05-03'),
    );
    editor.undo();
    await wait('undo of the date edit', () => editor.getValue() === source);
    const { clipboard } = navigator,
      { readText, writeText } = clipboard;
    let copied = '';
    clipboard.writeText = async (text) => void (copied = text);
    clipboard.readText = async () => copied;
    try {
      const use = async (label, title) => {
        document.activeElement.blur();
        // Undo makes the panel again, a moment after it changed the text.
        await new Promise((resolve) => setTimeout(resolve, 400));
        view.containerEl.querySelector(`[aria-label="Property type for ${label}"]`).click();
        await wait(title + ' in the menu', () => menuItem(title));
        // Obsidian ignores a click in the moment when the menu opens.
        await new Promise((resolve) => setTimeout(resolve, 100));
        menuItem(title).click();
        await wait('the menu to close', () => !document.querySelector('.menu'));
        // Leaving the field before the text arrives would move the cursor.
        await new Promise((resolve) => setTimeout(resolve, 100));
      };
      const changed = (from, to) =>
        wait(`${to} instead of ${from}`, () => {
          document.activeElement.blur();
          return editor.getValue() === source.replace(from, to);
        });
      await use('name', 'Copy');
      await wait('the copied name', () => copied === 'Alice');
      copied = 'Pasted';
      await use('name', 'Paste');
      await changed("'Alice'", "'PastedAlice'");
      editor.undo();
      await wait('undo of the pasted text', () => editor.getValue() === source);
      await use('name', 'Cut');
      await changed("'Alice'", "''");
      if (copied !== 'Alice') throw Error('Cut lost the name');
      editor.undo();
      await wait('undo of the cut', () => editor.getValue() === source);
      await use('since', 'Copy');
      await wait('the copied date', () => copied === '2026-01-08');
      copied = '2026-05-03';
      await use('since', 'Paste');
      await changed('2026-01-08', '2026-05-03');
      editor.undo();
      await wait('undo of the pasted date', () => editor.getValue() === source);
    } finally {
      Object.assign(clipboard, { readText, writeText });
    }
    const add = await wait('the nested author Add button', () =>
      view.containerEl.querySelector(
        '[data-property-key="author"] .markdown-plus-property-tree > .markdown-plus-property-add',
      ),
    );
    const nativeAdd = view.containerEl.querySelector(
      '.metadata-add-button:not(.markdown-plus-property-add)',
    );
    if (add.tagName !== nativeAdd?.tagName || add.innerHTML !== nativeAdd.innerHTML)
      throw Error('Expected the native Add property button');
    add.click();
    const name = await wait('an inline property name', () =>
      view.containerEl.querySelector('.markdown-plus-property-draft'),
    );
    name.value = 'ali';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    const suggestion = await wait('the suggested property name', () =>
      [...document.querySelectorAll('.markdown-plus-property-suggestion')].find(
        (item) => item.textContent.trim() === 'aliases',
      ),
    );
    if (suggestion.querySelector('.suggestion-highlight')?.textContent !== 'ali')
      throw Error('Expected the native property suggestion highlight');
    suggestion.click();
    await wait('a new property in the nested object', () => /^  aliases:/m.test(editor.getValue()));
    const subType = await wait('the new nested property type icon', () =>
      view.containerEl.querySelector('[aria-label="Property type for aliases"]'),
    );
    subType.click();
    const subMenu = await wait('the new nested property submenu', () => menuItem('Property type'));
    subMenu.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    subMenu.click();
    checkNestedOrder(await wait('Nested in the new property submenu', () => menuItem('Nested')));
    menuItem('Text').click();
    await wait('the nested Properties menu to close', () => !document.querySelector('.menu'));
    editor.undo();
    await wait('undo of property creation', () => editor.getValue() === source);
    const draftIcon = await wait('the draft property type menu', () =>
      view.containerEl.querySelector('[data-property-key="draft"] .metadata-property-icon'),
    );
    draftIcon.click();
    const typeMenu = await wait('the Property type submenu', () =>
      [...document.querySelectorAll('.menu-item')].find(
        (item) => item.textContent.trim() === 'Property type',
      ),
    );
    typeMenu.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    typeMenu.click();
    const nestedType = await wait('the Nested property type', () => menuItem('Nested'));
    checkNestedOrder(nestedType);
    nestedType.click();
    await wait('the native menu to close before editing', () => !document.querySelector('.menu'));
    const initialControls = await wait('the empty nested property controls', () => {
      const controls = view.containerEl.querySelectorAll(
        '[data-property-key="draft"] .markdown-plus-property-add',
      );
      return controls.length === 2 && [...controls];
    });
    if (editor.getValue() !== source || document.querySelector('.modal-container'))
      throw Error('Selecting Nested on an empty value should open the controls directly');
    initialControls[0].click();
    const firstName = await wait('the first key in a new nested object', () =>
      view.containerEl.querySelector('[data-property-key="draft"] .markdown-plus-property-draft'),
    );
    firstName.value = 'status';
    firstName.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await wait('the first key in YAML', () => {
      const yaml = editor.getValue().split(/^---$/m)[1];
      return window.__MARKDOWN_PLUS_TEST_API__.parseYaml(yaml)?.draft?.status === null;
    });
    editor.undo();
    await wait('undo of the new nested object', () => editor.getValue() === source);
    await app.metadataTypeManager.unsetType('draft');
    await view.save();
    const preview = await open('properties.md');
    const file = preview.file;
    try {
      const field = await wait('the Reading View Properties input', () => input(reading(preview)));
      field.focus();
      field.textContent = 'Alicia';
      field.blur();
      await wait(
        'the Reading View Properties write',
        async () => (await app.vault.read(file)) !== source,
      );
      return { live, reading: (await app.vault.read(file)) === changed };
    } finally {
      await app.vault.modify(file, source);
    }
  } finally {
    if (
      app.workspace.activeLeaf.view === view &&
      view.getState().mode === 'source' &&
      editor.getValue() !== source
    ) {
      editor.setValue(source);
      await view.save();
    }
  }
}

export function checkProperties(result) {
  assert.deepEqual(result, { live: true, reading: true });
}
