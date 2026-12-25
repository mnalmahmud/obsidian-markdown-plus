import assert from 'node:assert/strict';

export async function citations() {
  const { open, reading, wait, all, defs, targets, refs } = nativeTest;
  const root = reading(await open('citations.md'));
  await wait('the generated bibliography', () => root.querySelector('#refs .csl-bib-body'));
  if (document.body.textContent.includes('citeproc-js implements the Citation Style Language'))
    throw Error('Unexpected citeproc-js credit in the Obsidian UI');
  const text = root.textContent;
  const ids = targets(root);
  return {
    names: ['First Book', 'Another Book'].filter((name) => text.includes(name)),
    definitions: all(root, defs).map((node) =>
      Number(/^fn-(\d+)/.exec(node.dataset.footnoteId)[1]),
    ),
    navigation: all(root, refs + ', a.footnote-backref').every((link) =>
      ids.has(link.hash.slice(1)),
    ),
    unresolved: text.includes('[@missing]'),
    literal: all(root, 'code').some((node) => node.textContent === '[@literal]'),
    raw: text.includes('[@smith2024]'),
  };
}

export function checkCitations(result) {
  assert.deepEqual(result, {
    names: ['First Book', 'Another Book'],
    definitions: [1, 2, 3, 4],
    navigation: true,
    unresolved: true,
    literal: true,
    raw: false,
  });
}

/** Other plugins render short texts in the name of a note, and table values do so too. */
export async function citedSnippet() {
  const { MarkdownRenderer, Component } = window.__MARKDOWN_PLUS_TEST_API__;
  const source =
    '---\nbibliography: references.bib\n---\n\nWhole note [@smith2024], ![[#^tbl-n:A.B]] rows.\n\n' +
    '| N | B |\n| - | - |\n| A | 7 |\n\n^tbl-n\n';
  const { path } = await app.vault.create('cited-snippet.md', source);
  const root = nativeTest.reading(await nativeTest.open(path));
  await nativeTest.wait('the table value', () => root.textContent.includes('7 rows'));
  const owner = new Component();
  owner.load();
  const render = async (text, done) => {
    const element = document.body.createDiv();
    await MarkdownRenderer.render(app, text, element, path, owner);
    await nativeTest.wait('the rendered text', () => done(element.textContent));
    const shown = element.textContent.trim();
    element.remove();
    return shown;
  };
  const snippet = await render('Only **this**.', (text) => text.includes('Only this.')),
    whole = await render(source, (text) => text.includes('First Book'));
  owner.unload();
  return { snippet, whole: whole.includes('(Smith, 2024), 7 rows') };
}

export const checkCitedSnippet = (result) =>
  assert.deepEqual(result, { snippet: 'Only this.', whole: true });

export async function completeCitation(client) {
  await client.run(async () => {
    const citations = app.vault.getAbstractFileByPath('citations.md');
    const code = '\n\n```text\n@sm\n```\n';
    const file = await app.vault.create(
      'citation-completion.md',
      (await app.vault.read(citations)) + code,
    );
    const view = await nativeTest.open(file.path, 'live');
    const editor = view.editor;
    const plugin = app.plugins.plugins[window.__MARKDOWN_PLUS_TEST_ID__];
    const provider = app.workspace.editorSuggest.suggests.find(
      (suggest) => suggest.documents === plugin.documents,
    );
    const inside = editor.offsetToPos(editor.getValue().lastIndexOf('@sm') + 3);
    editor.scrollIntoView({ from: inside, to: inside }, true);
    await nativeTest.wait(
      'native syntax to rule out an in-code citation',
      () => provider.onTrigger(inside, editor, file) === null,
    );
    // Obsidian 1.16's editor loses lines when typed text holds line breaks.
    editor.replaceRange('\n\n', editor.offsetToPos(editor.getValue().length));
    editor.setCursor(editor.offsetToPos(editor.getValue().length));
    editor.focus();
  });
  const query = await client.run(() => {
    const [major, minor, patch] = window.__MARKDOWN_PLUS_TEST_API__.apiVersion
      .split('.')
      .map(Number);
    return major > 1 || minor > 15 || (minor === 15 && patch >= 1) ? 'Fírst' : 'First';
  });
  await client.send('Input.insertText', { text: '@' + query });
  await client.run(() =>
    nativeTest.wait('the Smith citation suggestion', () =>
      [...document.querySelectorAll('.suggestion-container .suggestion-item')].some(
        (item) => item.getBoundingClientRect().height && item.textContent.includes('smith2024'),
      ),
    ),
  );
  for (const type of ['keyDown', 'keyUp'])
    await client.send('Input.dispatchKeyEvent', {
      type,
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
    });
  const current = await client.run(() => app.workspace.activeLeaf.view.editor.getValue());
  assert.ok(current.endsWith('@smith2024'), 'Selecting the suggestion did not insert its key');
  // A table cell has an editor of its own, which holds only the text of the cell.
  await client.run(async () => {
    const view = app.workspace.activeLeaf.view,
      { editor } = view;
    editor.replaceRange(
      '\n\n| Cell |\n| ---- |\n| Here |\n\nEnd',
      editor.offsetToPos(editor.getValue().length),
    );
    await nativeTest.wait('the table', () => view.containerEl.querySelector('.cm-table-widget'));
    editor.setCursor(editor.offsetToPos(editor.getValue().lastIndexOf('Here') + 4));
    await nativeTest.wait('the cell editor', () =>
      view.containerEl.querySelector('.cm-table-widget .cm-content'),
    );
  });
  await client.send('Input.insertText', { text: ' @' + query });
  await client.run(() =>
    nativeTest.wait('the Smith citation suggestion in a table cell', () =>
      [...document.querySelectorAll('.suggestion-container .suggestion-item')].some(
        (item) => item.getBoundingClientRect().height && item.textContent.includes('smith2024'),
      ),
    ),
  );
}

export async function repeatedSource(client) {
  const text = await client.run(async () => {
    const { open, reading, wait } = nativeTest;
    const entry = (title) =>
      JSON.stringify([{ id: 'same', type: 'book', title, issued: { 'date-parts': [[2020]] } }]);
    await app.vault.create('first-sources.json', entry('First Title'));
    await app.vault.create('second-sources.json', entry('Second Title'));
    const file = await app.vault.create(
      'repeated-source.md',
      '---\nbibliography: [first-sources.json, second-sources.json]\ncsl: apa\n---\n\nSee [@same].\n',
    );
    const root = reading(await open(file.path));
    return wait('the citation', () => !root.textContent.includes('@same') && root.textContent);
  });
  assert.match(text, /First Title/);
  assert.doesNotMatch(text, /Second Title/);
}
