import assert from 'node:assert/strict';

export async function liveReferences(client) {
  const result = await client.run(async () => {
    const { open, wait } = nativeTest;
    const source = [
      '# Links',
      '',
      'By heading [@sec:unique].',
      '',
      'By block [@fig:anchored].',
      '',
      'By duplicate [@sec:second].',
      '',
      'By generated target [@fig:generated].',
      '',
      '::: {.reference-check}',
      '',
      'By widget [@sec:unique].',
      '',
      ':::',
      '',
      '{#sec:unique}',
      '## Unique target',
      '',
      '## Duplicate heading',
      '',
      '{#sec:second}',
      '## Duplicate heading',
      '',
      '![Anchored](sample.svg){#fig:anchored}',
      '',
      '^figure-anchor',
      '',
      '![Generated](sample.svg){#fig:generated}',
    ].join('\n');
    const file = await app.vault.create('reference-navigation.md', source);
    const view = await open(file.path, 'live');
    const editor = view.editor;
    const workspace = app.workspace;
    const original = workspace.openLinkText;
    const hadOwn = Object.hasOwn(workspace, 'openLinkText');
    const leaves = new Set(workspace.getLeavesOfType('markdown'));
    const calls = [];
    const pagePreviews = [];
    const hover = workspace.on('hover-link', (event) => pagePreviews.push(event.linktext));
    let newTab;
    workspace.openLinkText = async (link, path, paneType) => {
      calls.push({ link, path, paneType });
      if (paneType) {
        newTab = original.call(workspace, link, path, paneType);
        await newTab;
      }
    };
    const start = () => {
      editor.setCursor({ line: 0, ch: 0 });
      editor.scrollIntoView({ from: { line: 0, ch: 0 }, to: { line: 8, ch: 0 } }, true);
    };
    const link = (prefix) =>
      wait(`the rendered ${prefix} link`, () =>
        [...editor.cm.contentDOM.querySelectorAll('.cm-line')]
          .find((line) => line.textContent.startsWith(prefix))
          ?.querySelector('a.extended-markdown-reference'),
      );
    const activate = (element, detail, modifiers = {}) => {
      const options = { bubbles: true, cancelable: true, detail, ...modifiers };
      if (detail) element.dispatchEvent(new MouseEvent('mousedown', options));
      element.dispatchEvent(new MouseEvent('click', options));
    };
    try {
      await wait('native heading and block metadata', () => {
        const cache = app.metadataCache.getFileCache(file);
        return (
          cache?.headings?.some((heading) => heading.heading === 'Unique target') &&
          cache.blocks?.['figure-anchor']
        );
      });
      start();
      const heading = await link('By heading');
      heading.dispatchEvent(new MouseEvent('mouseenter', { ctrlKey: true }));
      activate(heading, 1);

      const metadata = app.metadataCache;
      const getFileCache = metadata.getFileCache;
      const hadCacheMethod = Object.hasOwn(metadata, 'getFileCache');
      const current = getFileCache.call(metadata, file);
      let stale;
      metadata.getFileCache = function (target) {
        return target === file
          ? { ...current, headings: current.headings.filter((h) => h.heading !== 'Unique target') }
          : getFileCache.call(this, target);
      };
      try {
        activate(heading, 0);
        stale = editor.posToOffset(editor.getCursor()) === source.indexOf('## Unique target');
      } finally {
        if (hadCacheMethod) metadata.getFileCache = getFileCache;
        else delete metadata.getFileCache;
      }
      start();
      activate(await link('By duplicate'), 0);
      const duplicate =
        editor.posToOffset(editor.getCursor()) === source.lastIndexOf('## Duplicate heading');
      start();
      activate(await link('By generated target'), 1, { ctrlKey: true });
      const generated = editor.posToOffset(editor.getCursor()) === source.indexOf('![Generated]');
      start();
      const blockPreview = await wait('the reference inside a block preview', () =>
        editor.cm.contentDOM.querySelector('.reference-check a[data-extended-markdown-reference]'),
      );
      activate(blockPreview, 1);
      activate(await link('By block'), 1, { ctrlKey: true });
      await newTab;
      workspace.setActiveLeaf(view.leaf);
      editor.setCursor(editor.offsetToPos(source.indexOf('[@sec:unique]') + 5));
      editor.focus();
      if (
        !app.commands.executeCommandById(
          window.__EXTENDED_MARKDOWN_TEST_ID__ + ':rename-cross-reference',
        )
      )
        throw Error('Rename cross-reference was unavailable');
      const input = await wait('the cross-reference rename dialog', () =>
        document.querySelector('.modal input[aria-label="Cross-reference ID"]'),
      );
      if (input.value !== 'sec:unique') throw Error('The rename dialog selected the wrong ID');
      input.value = 'sec:renamed';
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      if (editor.getValue() !== source.replaceAll('sec:unique', 'sec:renamed'))
        throw Error('Rename did not update the target and both references');
      editor.undo();
      if (editor.getValue() !== source) throw Error('Rename must undo as one edit');
      return {
        calls: calls.map(({ link, path, paneType }) => [link, path, !!paneType]),
        hover: pagePreviews.includes('#Unique target'),
        duplicate,
        generated,
        stale,
        newTab: workspace
          .getLeavesOfType('markdown')
          .some((leaf) => !leaves.has(leaf) && leaf.view.file === file),
        source: editor.getValue() === source,
      };
    } finally {
      for (const leaf of workspace.getLeavesOfType('markdown'))
        if (!leaves.has(leaf)) leaf.detach();
      workspace.offref(hover);
      if (hadOwn) workspace.openLinkText = original;
      else delete workspace.openLinkText;
    }
  });
  assert.deepEqual(result, {
    calls: [
      ['#Unique target', 'reference-navigation.md', false],
      ['#Unique target', 'reference-navigation.md', false],
      ['#^figure-anchor', 'reference-navigation.md', true],
    ],
    hover: true,
    duplicate: true,
    generated: true,
    stale: true,
    newTab: true,
    source: true,
  });
}

export async function blockFigures(client) {
  const state = await client.run(async () => {
    const { all, open, wait } = nativeTest;
    const other = await app.vault.create('figures-other.md', '![[sample.svg|Far]] ^fig-far');
    const file = await app.vault.create(
      'figures.md',
      [
        'Start',
        'See [[#^fig-flow]], [[figures-other#^fig-far]], [[#^fig-flow|this]] and [[#^thm-p]].',
        '![[sample.svg|First]] ^fig-first',
        '```mermaid\ngraph TD\nA --> B\n```\n\nFigure: The *flow*\n\n^fig-flow',
        '> [!theorem] Pythagoras\n> Text\n\n^thm-p',
        '> [!lemma]\n> Text\n\n^lem-q',
        'End',
      ].join('\n\n'),
    );
    const read = (root, selector) =>
      all(root, selector)
        .filter((node) => !node.closest('.internal-embed'))
        .map((node) => node.textContent.trim());
    let view = await open(file.path);
    const page = view.previewMode.containerEl;
    const reading = {
      links: read(page, 'a.internal-link'),
      captions: read(page, 'figcaption, .callout-title-inner'),
    };
    await app.vault.modify(other, '![[sample.svg|New]] ^fig-new\n\n![[sample.svg|Far]] ^fig-far');
    await wait('the other note’s new number', () =>
      read(page, 'a.internal-link').includes('figures-other > Figure 2'),
    );
    view = await open(file.path, 'live');
    const editor = view.editor.cm.contentDOM;
    const titles = () => read(editor, '.extended-markdown-editor-caption, .callout-title-inner');
    const links = () => read(editor, 'a.extended-markdown-text');
    await wait(
      'live numbers',
      () => links()[1] === 'figures-other > Figure 2' && titles()[2]?.includes('1:'),
    );
    const live = { links: links(), captions: titles() };
    view.editor.replaceRange('![[sample.svg|Zero]] ^fig-zero\n\n', { line: 0, ch: 0 });
    await wait('renumbered figures', () => links()[0] === 'Figure 3' && titles().length === 5);
    const renumbered = titles();
    view.editor.focus();
    view.editor.setCursor({ line: 4, ch: 8 });
    await wait('the link source at the cursor', () =>
      editor.textContent.includes('[[#^fig-flow]]'),
    );
    view.editor.setCursor({ line: 2, ch: 0 });
    const link = await wait('the link to the other note', () =>
      [...editor.querySelectorAll('a.extended-markdown-text')].find((node) =>
        node.textContent.startsWith('figures-other'),
      ),
    );
    // Images above the link move it while they load.
    let box;
    await wait('the link to stop moving', async () => {
      link.scrollIntoView({ block: 'center' });
      const before = link.getBoundingClientRect();
      await new Promise((resolve) => setTimeout(resolve, 300));
      box = link.getBoundingClientRect();
      return link.isConnected && box.y === before.y;
    });
    return { reading, live, renumbered, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  const captions = ['Figure 1: First', 'Figure 2: The flow', 'Theorem 1: Pythagoras', 'Lemma 1'];
  assert.deepEqual(state.reading, {
    links: ['Figure 2', 'figures-other > Figure 1', 'this', 'Theorem 1'],
    captions,
  });
  assert.deepEqual(state.live, {
    links: ['Figure 2', 'figures-other > Figure 2', 'Theorem 1'],
    captions,
  });
  assert.deepEqual(state.renumbered, [
    'Figure 1: Zero',
    'Figure 2: First',
    'Figure 3: The flow',
    ...captions.slice(2),
  ]);
  for (const type of ['mousePressed', 'mouseReleased'])
    await client.send('Input.dispatchMouseEvent', {
      type,
      x: state.x,
      y: state.y,
      button: 'left',
      clickCount: 1,
    });
  await client.run(() =>
    nativeTest.wait(
      'the other note to open',
      () => app.workspace.activeLeaf.view.file?.path === 'figures-other.md',
    ),
  );
}

export async function nativeCaptions(client) {
  const result = await client.run(async () => {
    const { open, wait } = nativeTest;
    const caption = 'Table: **Inventory** {#tbl:inventory .reviewed lang=bn}';
    const source = [
      'Start',
      '',
      '| Item | Count |',
      '| ---- | ----- |',
      '| A    | 2     |',
      '',
      caption,
      '',
      '![**Diagram**](sample.svg)',
      '',
      '```js {#lst:hello .numberLines caption="Greetings"}',
      'console.log(1);',
      '```',
    ].join('\n');
    const file = await app.vault.create('native-captions.md', source);
    const view = await open(file.path, 'live');
    const editor = view.editor;
    const root = editor.cm.contentDOM;
    const selector = '.cm-table-widget table.reviewed[lang="bn"]';
    const captionText = (text) =>
      [...root.querySelectorAll('.extended-markdown-editor-caption')].find(
        (element) => element.textContent.trim() === text,
      );
    try {
      editor.setCursor({ line: 0, ch: 0 });
      await wait(
        'the styled native table and its rendered caption',
        () => root.querySelector(selector) && captionText('Inventory')?.querySelector('strong'),
      );
      const image = await wait(
        'the native image and its rendered caption',
        () =>
          captionText('Diagram')?.querySelector('strong') && root.querySelector('.image-embed img'),
      );
      if (image.closest('.extended-markdown-block-preview'))
        throw Error('A figure caption replaced the native image');
      await wait(
        'the native highlighted code block and listing caption',
        () =>
          captionText('Greetings') &&
          [...root.querySelectorAll('.HyperMD-codeblock .cm-hmd-codeblock')].some(
            (token) => token.textContent === 'console',
          ),
      );
      editor.setCursor({ line: 6, ch: 3 });
      await wait(
        'the editable caption source and retained table',
        () =>
          root.querySelector(selector) &&
          !captionText('Inventory') &&
          root.textContent.includes('Table:'),
      );
      editor.setCursor({ line: 0, ch: 0 });
      const add = await wait('Obsidian’s add-table-row control', () =>
        root.querySelector('.cm-table-widget .table-row-btn'),
      );
      const before = editor.getValue();
      add.click();
      await wait('a native table row edit', () => editor.getValue() !== before);
      if (!editor.getValue().includes(caption)) throw Error('The native edit changed the caption');
      editor.undo();
      if (editor.getValue() !== before) throw Error('The native table edit did not undo exactly');
      const referenced =
        '---\nbibliography: references.bib\ncsl: apa\n---\n\n' +
        source.replace('| A    | 2     |', '| A[^note] | [@eq:energy] and [@smith2024] |') +
        '\n\n$$\nE = mc^2\n$$\n{#eq:energy}\n\n[^note]: Definition outside the table.';
      for (const withCaption of [true, false]) {
        editor.setValue(withCaption ? referenced : referenced.replace(caption + '\n\n', ''));
        editor.setCursor({ line: 0, ch: 0 });
        await wait(
          'the note-wide footnote ordinal localized for the pipe table',
          () =>
            root
              .querySelector('.cm-table-widget table td a[data-extended-markdown-footnote="note"]')
              ?.textContent.replace(/[[\]\s]/g, '') === (withCaption ? '১' : '1'),
        );
        await wait('a formatted citation and equation reference in the native table', () => {
          const cell = root.querySelector('.cm-table-widget table td:nth-child(2)');
          return (
            cell?.textContent.includes('Smith') &&
            cell.querySelector('a[data-extended-markdown-reference]')
          );
        });
        const position = editor.offsetToPos(editor.getValue().indexOf('[^note]') + 2);
        editor.focus();
        editor.setCursor(position);
        const content = await wait(
          'the native table cell editor revealing the original reference',
          () =>
            [...root.querySelectorAll('.cm-table-widget .table-cell-wrapper .cm-content')].find(
              (content) => content.textContent.includes('[^note]'),
            ),
        );
        if (root.querySelectorAll('.cm-table-widget table').length !== 1)
          throw Error('The native cell editor rendered a copy of the note');
        if (withCaption) {
          const cellEditor = editor.cm.constructor.findFromDOM(content);
          cellEditor.dispatch({ changes: { from: 0, insert: 'Z' }, userEvent: 'input.type' });
          await wait('the native cell edit reaching the source note', () =>
            editor.getValue().includes('ZA[^note]'),
          );
          editor.undo();
          if (editor.getValue().includes('ZA[^note]'))
            throw Error('The native cell edit must undo');
        }
        editor.setCursor({ line: 5, ch: 0 });
        await wait('the localized cell marker after source editing', () =>
          root.querySelector('.cm-table-widget td a[data-extended-markdown-footnote="note"]'),
        );
      }
      const math = await wait('the equation number beside native MathJax', () => {
        const math = root.querySelector(
          '.math-block.cm-embed-block[data-extended-markdown-reference-target="eq:energy"]',
        );
        return (
          math?.querySelector('mjx-container') &&
          math.querySelector('.extended-markdown-equation-number')?.textContent === '(1)' &&
          math
        );
      });
      math.querySelector('.edit-block-button').click();
      await wait('native math source after pressing its edit button', () =>
        [...root.querySelectorAll('.cm-line')].some((line) =>
          line.textContent.includes('E = mc^2'),
        ),
      );
      return true;
    } finally {
      await open('syntax.md', 'live', view.leaf);
      await app.vault.delete(file);
    }
  });
  assert.equal(result, true);
}

export async function pandocForms() {
  const source = `# Start

See [[#Methods now {#sec methods}]], [@sec:methods] and [@eq:energy].

$$x$$ {#eq:energy}

![A](sample.svg){width=80%}

Filler.

## Methods *now* {#sec:methods}

Text[^1].

::: {#footnotes}
:::

End.

[^1]: Note.
`;
  const { open, reading: readingRoot, wait } = nativeTest;
  const file = await app.vault.create('pandoc-forms.md', source);
  const root = readingRoot(await open(file.path));
  await wait('the numbered equation', () =>
    root.querySelector('.extended-markdown-equation-number'),
  );
  const heading = root.querySelector('h2');
  const image = await wait('the sized image', () => {
    const node = root.querySelector('img');
    return node?.clientWidth && node;
  });
  const reading = {
    heading: heading.textContent.trim(),
    nativeName: heading.dataset.heading,
    cachedName: app.metadataCache.getFileCache(file).headings.at(-1).heading,
    nativeLinkResolved: !root.querySelector('a.internal-link.is-unresolved'),
    references: [...root.querySelectorAll('[data-extended-markdown-reference-cluster]')].map(
      (node) => node.textContent,
    ),
    footnotesPlaced: !!root.querySelector('#footnotes section.footnotes'),
    imageShare: Math.round((image.clientWidth / image.closest('p, figure').clientWidth) * 100),
  };
  const pane = app.workspace.getRightLeaf(true);
  await pane.setViewState({ type: 'outline', state: { file: file.path } });
  await app.workspace.revealLeaf(pane);
  const names = () =>
    [...pane.view.containerEl.querySelectorAll('.tree-item-self .tree-item-inner')].map(
      (row) => row.textContent,
    );
  try {
    await wait('the Outline without attributes', () => names().at(-1)?.startsWith('Methods'));
    await new Promise((resolve) => setTimeout(resolve, 300));
    reading.outline = names();
  } finally {
    pane.detach();
  }
  const live = await open(file.path, 'live');
  live.editor.setCursor({ line: 1, ch: 0 });
  const content = live.containerEl.querySelector('.cm-content');
  await wait('the Live Preview references', () =>
    [...content.querySelectorAll('a')].some((node) => node.textContent === 'Equation 1'),
  );
  const line = (text) =>
    [...content.querySelectorAll('.cm-line')].find((node) => node.textContent.includes(text))
      ?.textContent;
  await new Promise((resolve) => setTimeout(resolve, 300));
  return {
    reading,
    live: {
      heading: content
        .querySelector('.cm-line.HyperMD-header-2')
        ?.textContent.replace('\u200b', '')
        .trim(),
      label: content.textContent.includes('{#eq:energy}'),
      number: content.querySelector('.extended-markdown-equation-number')?.textContent,
      footnotes: !!content.querySelector('section.footnotes'),
    },
  };
}

export function checkPandocForms(value) {
  const { imageShare, ...reading } = value.reading;
  assert.ok(Math.abs(imageShare - 80) <= 1, 'The image is ' + imageShare + '% wide');
  assert.deepEqual(reading, {
    heading: 'Methods now',
    nativeName: 'Methods *now* {#sec:methods}',
    cachedName: 'Methods *now* {#sec:methods}',
    nativeLinkResolved: true,
    references: ['Section 1.1', 'Equation 1'],
    footnotesPlaced: true,
    outline: ['Start', 'Methods now'],
  });
  assert.deepEqual(value.live, {
    heading: 'Methods now',
    label: false,
    number: '(1)',
    footnotes: true,
  });
}
