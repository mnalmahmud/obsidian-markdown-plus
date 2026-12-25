import assert from 'node:assert/strict';

export const viewCases = [
  ['Reading View numbering and footnote navigation', readingNumbering, checkNumbering],
  [
    'Live Preview source reveal, renumbering, undo and footnote previews',
    async (client) => {
      const result = await client.run(liveNumbering);
      checkLiveNumbering(result);
      await checkNativeFootnoteHover(client);
      return result;
    },
  ],
  ['BOM, CRLF and literal brackets in footnote definitions', boundaries, checkBoundaries],
  ['Section and block embeds across panes', embeds, checkEmbeds],
  ['Extended Markdown alongside native links and embeds', syntax, checkSyntax],
  ['Live Preview cross-references follow native destinations', liveReferences],
  ['Live Preview attribute edits', attributes, checkAttributes],
  ['Smart list commands keep fancy-list items intact', fancyListEditing],
  ['Obsidian block IDs number figures and their links', blockFigures],
  ['Embeds inside a sentence continue the sentence', inlineEmbeds],
  ['Property values show in the text and follow the Properties', propertyValues],
  ['An embed can show a range of blocks', blockRanges],
  ['A range can start or end inside a callout', calloutRanges],
  ['A stopped worker fails one note only', stoppedWorker],
  ['A source in two bibliographies is cited from the first', repeatedSource],
  ['Notes on code lines show beside the code and stay out of copies', codeNotes],
  ['Property embeds follow a renamed property', propertyRenames],
  ['Table values show values of other tables', nestedValues],
  ['Numbering continues from the previous note', continuedNumbering],
  ['Table cells merge, and come apart while the table is edited', mergedCells],
  // Leaves a table cell by script, so scripts cannot enter the next one with the cursor.
  ['Table values show in the text and follow renamed rows and columns', tableValues],
  ['Margin notes stand beside their text, or stay at the end', marginNotes],
  ['Captions retain native table, image and code controls', nativeCaptions],
  ['Footnote clipboard and rename preserve definitions and resolve collisions', copyFootnotes],
  ['Pandoc headings, equations and links work in both views', pandocForms, checkPandocForms],
  ['Contents and footnote commands edit the note', commands, checkCommands],
  ['Code names, grids, theorems and image widths work in both views', layouts, checkLayouts],
  ['Nested Properties editing preserves YAML', properties, checkProperties],
  ['Chicago citations share Obsidian’s footnote sequence', citations, checkCitations],
  ['Native suggestions insert citation IDs', completeCitation],
  ['Native Outline displays the note’s section numbers', outlineNumbers],
].map(([name, probe, verify]) => ({
  name,
  run: verify
    ? async (client) => {
        const value = await client.run(probe);
        verify(value);
        return value;
      }
    : probe,
}));

async function outlineNumbers(client) {
  const result = await client.run(async () => {
    const { open, reading, all, wait } = nativeTest;
    let view = await open('syntax.md');
    const file = view.file;
    const source = await app.vault.cachedRead(file);
    const pane = app.workspace.getRightLeaf(true);
    const attribute = 'data-extended-markdown-outline-number';
    const rows = () => [
      ...pane.view.containerEl.querySelectorAll('.tree-item-self .tree-item-inner'),
    ];
    const prefixes = () => rows().map((row) => row.getAttribute(attribute));
    try {
      await pane.setViewState({ type: 'outline', state: { file: file.path } });
      await app.workspace.revealLeaf(pane);
      app.workspace.setActiveLeaf(view.leaf);
      await wait('the numbered native Outline heading', () => prefixes().includes('1'));
      const draft = source
        .replace('numberSections: true', 'numberSections: true\nsectionsDepth: -1\nlang: bn')
        .replace('{#sec:details}', '{#sec:details .unnumbered}');
      await app.vault.modify(file, draft);
      const expected = ['১', null, '১.১', '১.২'];
      await wait(
        'localized Outline numbers with distinct duplicate headings',
        () => prefixes().join('|') === expected.join('|'),
      );
      const labels = rows().map((row) => row.textContent);
      const computed = getComputedStyle(rows()[0], '::before').content;
      await open('properties.md', 'reading', view.leaf);
      await wait(
        'the unnumbered note in Outline',
        () =>
          pane.view.file?.path === 'properties.md' && prefixes().every((value) => value === null),
      );
      view = await open('syntax.md', 'reading', view.leaf);
      const rendered = await wait('matching numbered Reading View headings', () => {
        const values = all(reading(view), '.extended-markdown-heading-number').map((el) =>
          el.textContent.trim(),
        );
        return values.join('|') === expected.filter(Boolean).join('|') && values;
      });
      const lastHeading = await wait('the reopened Outline’s last heading', () =>
        rows().find((row) => row.getAttribute(attribute) === expected.at(-1)),
      );
      const destination = app.metadataCache.getFileCache(file).headings.at(-1).position.start.line;
      const requests = [];
      const original = view.setEphemeralState;
      const hadOwn = Object.hasOwn(view, 'setEphemeralState');
      view.setEphemeralState = function (state) {
        requests.push(state.line);
        return original.call(this, state);
      };
      try {
        lastHeading.click();
      } finally {
        if (hadOwn) view.setEphemeralState = original;
        else delete view.setEphemeralState;
      }
      await app.vault.modify(file, draft.replace('numberSections: true', 'numberSections: false'));
      await wait(
        'the unnumbered Outline to clear its prefixes',
        () => rows().length === 4 && prefixes().every((value) => value === null),
      );
      return {
        labels,
        glyphs: computed.includes('১'),
        rendered,
        navigates: requests.includes(destination),
      };
    } finally {
      pane.detach();
      await app.vault.modify(file, source);
    }
  });
  assert.deepEqual(result, {
    labels: ['Overview', 'Details', 'Repeated title', 'Repeated title'],
    glyphs: true,
    rendered: ['১', '১.১', '১.২'],
    navigates: true,
  });
}

async function fancyListEditing(client) {
  const result = await client.run(async () => {
    const { open, wait } = nativeTest;
    const view = await open('syntax.md', 'live');
    const editor = view.editor;
    const original = editor.getValue();
    const plugin = app.plugins.plugins[window.__EXTENDED_MARKDOWN_TEST_ID__];
    const cases = [
      ['a.', 'b.', 'c.', ''],
      ['i.', 'ii.', 'iii.', '> '],
      ['(1)', '(2)', '(3)', ''],
      ['#.', '#.', '#.', ''],
    ];
    try {
      for (const [first, second, third, quote] of cases) {
        const source =
          quote + first + ' Parent\n' + quote + second + ' Child\n' + quote + third + ' Tail';
        editor.setValue(source);
        editor.setCursor({ line: 1, ch: editor.getLine(1).length });
        editor.exec('indentMore');
        const indent = editor.getValue();
        const lists = plugin.analyze(indent).lists;
        if (
          editor.getLine(1).slice(quote.length).trimStart() !== first + ' Child' ||
          editor.getLine(2) !== quote + second + ' Tail' ||
          lists[1]?.items[0]?.ordinal !== 1
        )
          throw Error('Unexpected fancy list indent: ' + JSON.stringify(indent));
        editor.undo();
        if (editor.getValue() !== source) throw Error('Indent and renumber must undo together');
        editor.redo();
        if (editor.getValue() !== indent) throw Error('Indent and renumber must redo together');
        editor.exec('indentLess');
        if (editor.getValue() !== source)
          throw Error('Unexpected fancy list outdent: ' + JSON.stringify(editor.getValue()));
      }
      const body = '> a. Parent\n> b. Child\n>    Continuation.\n>\n>    - Leaf\n> c. Tail';
      const smart = app.vault.getConfig('smartIndentList');
      const tabs = app.vault.getConfig('useTab');
      try {
        app.vault.setConfig('smartIndentList', true);
        for (const useTab of [true, false]) {
          app.vault.setConfig('useTab', useTab);
          editor.setValue(body);
          editor.setCursor({ line: 1, ch: editor.getLine(1).length });
          editor.exec('indentMore');
          const prefix = /^> ([\t ]+)/.exec(editor.getLine(1))?.[1];
          if (
            !prefix ||
            prefix.includes('\t') !== useTab ||
            editor.getLine(2) !== '> ' + prefix + '   Continuation.' ||
            editor.getLine(4) !== '> ' + prefix + '   - Leaf' ||
            editor.getLine(5) !== '> b. Tail'
          )
            throw Error(
              'Smart lists did not move the whole fancy item: ' + JSON.stringify(editor.getValue()),
            );
          editor.exec('indentLess');
          if (editor.getValue() !== body)
            throw Error(
              'Outdent did not return the entire fancy item: ' + JSON.stringify(editor.getValue()),
            );
        }
        editor.setSelection({ line: 1, ch: 5 }, { line: 1, ch: 10 });
        editor.exec('indentMore');
        if (editor.getLine(2) !== '>    Continuation.' || editor.getLine(4) !== '>    - Leaf')
          throw Error('A text selection moved unselected content');
        const list = 'a. First\n   - Child A\nb. Second\n   - Child B\nc. Third';
        const swapped = 'a. Second\n   - Child B\nb. First\n   - Child A\nc. Third';
        for (const [line, command] of [
          [0, 'swapLineDown'],
          [2, 'swapLineUp'],
        ]) {
          editor.setValue(list);
          editor.setCursor({ line, ch: 5 });
          editor.exec(command);
          if (editor.getValue() !== swapped)
            throw Error('Moving a fancy item split its children: ' + editor.getValue());
          editor.undo();
          if (editor.getValue() !== list)
            throw Error('The move and marker changes must undo together');
        }
        editor.setValue(list);
        editor.setCursor({ line: 0, ch: editor.getLine(0).length });
        editor.exec('toggleFold');
        await wait('the folded list item', () =>
          editor.cm.contentDOM.querySelector('.cm-foldPlaceholder'),
        );
        editor.cm.contentDOM.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        );
        if (editor.getValue() !== 'a. First\n   - Child A\nb. \nc. Second\n   - Child B\nd. Third')
          throw Error('Enter moved the contents of a folded item: ' + editor.getValue());
        app.vault.setConfig('smartIndentList', false);
        editor.setValue(body);
        editor.setCursor({ line: 1, ch: editor.getLine(1).length });
        editor.exec('indentMore');
        if (editor.getLine(2) !== '>    Continuation.' || editor.getLine(4) !== '>    - Leaf')
          throw Error('Disabling Smart lists moved unselected content');
      } finally {
        app.vault.setConfig('smartIndentList', smart);
        app.vault.setConfig('useTab', tabs);
      }
      editor.setValue('a. Parent\nb. Later');
      editor.setCursor({ line: 0, ch: editor.getLine(0).length });
      editor.cm.contentDOM.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await wait(
        'Enter to update following fancy list markers',
        () => editor.getValue() === 'a. Parent\nb. \nc. Later',
      );
      return true;
    } finally {
      editor.setValue(original);
      await view.save();
    }
  });
  assert.equal(result, true);
}

async function copyFootnotes(client) {
  const result = await client.run(async () => {
    const { open, wait } = nativeTest;
    const prose =
      '> [!note]\n> Copy [^named] again [^named]. Also ^[inline].\n\n| Column |\n| --- |\n| Cell[^named] |';
    const definition = '[^named]: First paragraph references [^needed].\n\n    Second paragraph.';
    const dependency = '[^needed]: This definition is required.';
    const quoted = definition
      .split('\n')
      .map((line) => (line ? '> ' + line : '>'))
      .join('\n');
    const source = [prose, '[^unused]: Skip this.', quoted, dependency].join('\n\n');
    const prefix = 'Destination\n\n';
    const destinationText =
      prefix + '\n\nExisting [^named] and [^needed].\n\n[^named]: Earlier.\n\n[^needed]: Another.';
    const file = await app.vault.create('clipboard-check.md', source);
    const destination = await app.vault.create('paste-check.md', destinationText);
    const view = await open(file.path, 'live');
    const clipboard = navigator.clipboard;
    const { writeText, readText } = clipboard;
    try {
      const editor = view.editor;
      editor.setSelection({ line: 0, ch: 0 }, editor.offsetToPos(prose.length));
      editor.focus();
      let copied;
      clipboard.writeText = async (text) => {
        copied = text;
      };
      const id = window.__EXTENDED_MARKDOWN_TEST_ID__;
      app.commands.executeCommandById(id + ':copy-with-footnotes');
      if (copied !== [prose, definition, dependency].join('\n\n'))
        throw Error('Unexpected copied Markdown: ' + JSON.stringify(copied));
      if (editor.getValue() !== source) throw Error('Copy changed the source note');
      const other = (await open(destination.path, 'live', view.leaf)).editor;
      clipboard.readText = async () => copied;
      other.setCursor(other.offsetToPos(prefix.length));
      other.focus();
      if (!app.commands.executeCommandById(id + ':paste-with-footnotes'))
        throw Error('Paste with footnotes was unavailable in the destination editor');
      const pasted = prose.replaceAll('[^named]', '[^named-2]');
      const expected =
        prefix +
        pasted +
        destinationText.slice(prefix.length) +
        '\n\n' +
        definition.replace('[^named]', '[^named-2]').replace('[^needed]', '[^needed-2]') +
        '\n\n' +
        dependency.replace('[^needed]', '[^needed-2]');
      await wait(
        'the footnote paste result',
        () => other.getValue() !== destinationText || document.querySelector('.notice'),
      );
      // Obsidian may pad newly pasted table cells when the caret lands in the table.
      const unpad = (text) =>
        text.replace(/^\|[ \t]*([^|\n]+?)[ \t]*\|$/gm, '| $1 |').replace(/^\| -+ \|$/gm, '| --- |');
      if (unpad(other.getValue()) !== unpad(expected))
        throw Error(
          'Unexpected pasted Markdown: ' +
            JSON.stringify(other.getValue()) +
            ' ' +
            (document.querySelector('.notice')?.textContent ?? ''),
        );
      if (other.getCursor().line !== (prefix + pasted).split('\n').length - 1)
        throw Error('Pasting moved the caret away from the inserted text');
      other.undo();
      if (other.getValue() !== destinationText) throw Error('Footnote paste must undo as one edit');
      const original = (await open(file.path, 'live', view.leaf)).editor;
      original.setCursor(original.offsetToPos(source.indexOf('[^named]') + 3));
      original.focus();
      if (!app.commands.executeCommandById(id + ':rename-footnote'))
        throw Error('Rename footnote was unavailable in the callout');
      const input = await wait('the native footnote rename dialog', () =>
        document.querySelector('.modal input[aria-label="Footnote ID"]'),
      );
      if (input.value !== 'named') throw Error('The rename dialog did not select the current ID');
      const submit = () =>
        input.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
      input.value = 'needed';
      submit();
      if (
        original.getValue() !== source ||
        !document.querySelector('.modal [role="alert"]')?.textContent.includes('already in use')
      )
        throw Error('A rename collision modified the source or did not show an error');
      input.value = 'new-name';
      submit();
      await wait(
        'a renamed definition and all references',
        () => original.getValue() === source.replaceAll('[^named]', '[^new-name]'),
      );
      original.undo();
      if (original.getValue() !== source) throw Error('Footnote rename must undo as one edit');
      return true;
    } finally {
      clipboard.writeText = writeText;
      clipboard.readText = readText;
      await open('syntax.md', 'live', view.leaf);
      await app.vault.delete(file);
      await app.vault.delete(destination);
    }
  });
  assert.equal(result, true);
}

async function pandocForms() {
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
function checkPandocForms(value) {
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
async function layouts() {
  const code = Array.from({ length: 4 }, (_, i) => 'line ' + (i + 1)).join('\n');
  const source = `Start.

\`\`\`js {filename="run.js" emphasize-lines="2-3"}
${code}
\`\`\`

::: {#fig:grid layout-ncol=2}

![A](sample.svg)

![B](sample.svg)

Both.

:::

::: {#thm:line}

## Line

Text.

:::

a ![C](sample.svg){#pic width=50%}
`;
  const { open, reading: readingRoot, wait } = nativeTest;
  const file = await app.vault.create('layouts.md', source);
  const grid = (root) => {
    const [a, b] = root.querySelectorAll('figure[layout-ncol] > figure');
    if (!a?.clientWidth || !b?.clientWidth) return;
    const [first, second] = [a, b].map((node) => node.getBoundingClientRect());
    return first.top === second.top && second.left > first.right;
  };
  const share = (image) =>
    Math.round((image.clientWidth / image.closest('p, .cm-line, .cm-content').clientWidth) * 100);
  const root = readingRoot(await open(file.path));
  await wait('the emphasized code', () => root.querySelector('.extended-markdown-emphasized-line'));
  const image = await wait('the sized image', () => {
    const node = root.querySelector('p > .internal-embed img, p > span .internal-embed img');
    return node?.clientWidth && node;
  });
  await wait('the figures', () => grid(root) !== undefined);
  const emphasized = root.querySelector('.extended-markdown-emphasized-line'),
    block = emphasized.closest('pre').querySelector('code');
  const reading = {
    filename: root.querySelector('.extended-markdown-code-filename')?.textContent,
    background: getComputedStyle(emphasized, '::after').backgroundColor !== 'rgba(0, 0, 0, 0)',
    lines: Math.round(
      block.getBoundingClientRect().height / parseFloat(getComputedStyle(block).lineHeight),
    ),
    grid: grid(root),
    theorem: root.querySelector('h2')?.textContent.trim(),
    share: share(image),
  };
  const live = await open(file.path, 'live');
  live.editor.setCursor({ line: 0, ch: 0 });
  const content = live.containerEl.querySelector('.cm-content');
  await wait('the Live Preview grid', () => grid(content) !== undefined);
  const sized = await wait('the Live Preview image', () => {
    const node = content.querySelector('[data-extended-markdown-image-width] img');
    return node?.clientWidth && node;
  });
  return {
    reading,
    live: {
      filename: content.querySelector('[data-extended-markdown-code-filename]')?.dataset
        .extendedMarkdownCodeFilename,
      emphasized: [...content.querySelectorAll('.extended-markdown-emphasized-line')].map(
        (line) => line.textContent,
      ),
      grid: grid(content),
      theorem: content.querySelector('h2')?.textContent.trim(),
      share: share(sized),
    },
  };
}
function checkLayouts({ reading, live }) {
  for (const view of [reading, live]) {
    assert.ok(Math.abs(view.share - 50) <= 2, 'The image is ' + view.share + '% wide');
    delete view.share;
  }
  assert.deepEqual(reading, {
    filename: 'run.js',
    background: true,
    lines: 4,
    grid: true,
    theorem: 'Theorem 1 (Line)',
  });
  assert.deepEqual(live, {
    filename: 'run.js',
    emphasized: ['line 2', 'line 3'],
    grid: true,
    theorem: 'Theorem 1 (Line)',
  });
}
async function commands() {
  const { open } = nativeTest;
  const file = await app.vault.create('commands.md', 'One[^5] two[^2].\n\n[^2]: Two.\n[^5]: Five.');
  const view = await open(file.path, 'live');
  const { editor } = view;
  const plugin = window.__EXTENDED_MARKDOWN_TEST_ID__;
  const run = (id) => app.commands.executeCommandById(plugin + ':' + id);
  editor.setCursor({ line: 0, ch: 5 });
  run('jump-footnote');
  const text = editor.getCursor();
  run('jump-footnote');
  const reference = editor.getCursor();
  run('renumber-footnotes');
  const renumbered = editor.getValue();
  editor.undo();
  const undone = editor.getValue();
  run('insert-contents');
  return { text, reference, renumbered, undone, contents: editor.getValue() };
}
function checkCommands(value) {
  const source = 'One[^5] two[^2].\n\n[^2]: Two.\n[^5]: Five.';
  assert.deepEqual(value, {
    text: { line: 3, ch: 6 },
    reference: { line: 0, ch: 3 },
    renumbered: 'One[^1] two[^2].\n\n[^2]: Two.\n[^1]: Five.',
    undone: source,
    contents: source.replace('.\n\n', '.\n\n{{TOC}}\n\n'),
  });
}
async function blockFigures(client) {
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

async function inlineEmbeds(client) {
  const state = await client.run(async () => {
    const rules = await app.vault.create(
      'rules.md',
      '---\ntitle: Rules\n---\n**40** things ^max\n\n- One item ^item',
    );
    await nativeTest.wait(
      'the block IDs',
      () => app.metadataCache.getFileCache(rules)?.blocks?.item,
    );
    const file = await app.vault.create(
      'inline-embeds.md',
      [
        'Start',
        'The limit is ![[rules#^max]], per day.',
        '![[rules#^max]]',
        'A list ![[rules#^item]] here.',
      ].join('\n\n'),
    );
    const shown = {};
    for (const mode of ['reading', 'live']) {
      const view = await nativeTest.open(file.path, mode);
      const root = mode === 'live' ? view.editor.cm.contentDOM : view.previewMode.containerEl;
      const embeds = await nativeTest.wait('the embeds', () => {
        const found = [...root.querySelectorAll('.internal-embed')];
        return (
          found.length === 3 &&
          found.every((embed) => embed.querySelector('p, li')) &&
          found[0].matches('.extended-markdown-inline-embed') &&
          // Obsidian first shows the Properties of the embedded note.
          !found[0].querySelector('.metadata-container') &&
          found
        );
      });
      const line = embeds[0].closest('p, .cm-line');
      shown[mode] = {
        display: embeds.map((embed) => getComputedStyle(embed).display),
        // One line of text, without the gap that the block ID leaves behind.
        text: line.textContent.trim(),
        lines: Math.round(
          line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight),
        ),
      };
    }
    return shown;
  });
  const expected = {
    display: ['inline', 'block', 'block'],
    text: 'The limit is 40 things, per day.',
    lines: 1,
  };
  assert.deepEqual(state, { reading: expected, live: expected });
}
async function propertyValues(client) {
  const state = await client.run(async () => {
    const properties = (price) =>
      `---\nprice: ${price}\nlimits:\n  daily: 7\ntags: [a, b]\nowner: "[[rules|Ada]]"\n---\n# Price\n\nBody`;
    const prices = await app.vault.create('prices.md', properties(40));
    const file = await app.vault.create(
      'property-values.md',
      [
        '---\nown: here\n---\nStart',
        'Costs ![[prices#:price]] now, ![[prices#:limits.daily]] ![[prices#:tags]] ![[#:own]] ![[prices#:owner]].',
        '![[prices#:price]]',
        '# Head ![[prices#:price]]',
        '| a |\n| - |\n| ![[prices#:price]] |',
        'None ![[prices#:nope]].',
      ].join('\n\n'),
    );
    await nativeTest.wait(
      'the Properties',
      () => app.metadataCache.getFileCache(prices)?.frontmatter,
    );
    const shown = {};
    for (const mode of ['reading', 'live']) {
      const view = await nativeTest.open(file.path, mode);
      if (mode === 'live') view.editor.setCursor({ line: 3, ch: 0 });
      const root = mode === 'live' ? view.editor.cm.contentDOM : view.previewMode.containerEl;
      const texts = () =>
        [...root.querySelectorAll('.extended-markdown-value')].map((e) => e.textContent.trim());
      const settled = (price) =>
        nativeTest.wait(`the price ${price}`, () => {
          const found = texts();
          return found.length === 9 && found.filter((t) => t === price).length === 4 && found;
        });
      const before = await settled('40');
      await app.vault.modify(prices, properties(55));
      await settled('55');
      await app.vault.modify(prices, properties(40));
      await settled('40');
      if (mode === 'live') {
        view.editor.focus();
        view.editor.setCursor({ line: 5, ch: 10 });
        await nativeTest.wait('the source', () => texts().length === 8);
        shown.editing = root.querySelector('.cm-active').innerText.split(' now')[0].trim();
        view.editor.blur();
        await settled('40');
        view.editor.setCursor({ line: 3, ch: 0 });
      }
      const line = root.querySelector('.extended-markdown-value').closest('p, .cm-line');
      shown[mode] = {
        values: before,
        text: line.textContent.trim(),
        height: Math.round(
          line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight),
        ),
        embeds: root.querySelectorAll('.internal-embed').length,
        links: root.querySelectorAll('.extended-markdown-value a.internal-link').length,
      };
    }
    const { editor } = app.workspace.activeLeaf.view;
    const line = editor.lastLine() + 1;
    editor.replaceRange('\n![[prices#:da]]', { line, ch: 0 });
    editor.setCursor({ line, ch: 13 });
    const suggest = app.workspace.editorSuggest.suggests.find((s) =>
      s.onTrigger({ line, ch: 13 }, editor, file),
    );
    suggest.context = { ...suggest.onTrigger({ line, ch: 13 }, editor, file), editor, file };
    const items = await suggest.getSuggestions(suggest.context);
    suggest.selectSuggestion(items[0]);
    shown.suggested = [items, editor.getLine(line), editor.getCursor().ch];
    return shown;
  });
  const expected = {
    values: ['40', '7', 'a, b', 'here', 'Ada', '40', '40', '40', 'No value for prices > nope'],
    text: 'Costs 40 now, 7 a, b here Ada.',
    height: 1,
    embeds: 0,
    links: 1,
  };
  assert.deepEqual(state, {
    reading: expected,
    live: expected,
    editing: 'Costs ![[prices#:price]]',
    suggested: [[{ name: 'limits.daily', text: '7' }], '![[prices#:limits.daily]]', 25],
  });
}
async function codeNotes(client) {
  const result = await client.run(async () => {
    const { open, wait } = nativeTest;
    const lines = Array.from({ length: 30 }, (_, at) => `print(${at})`);
    lines[2] = `print("${'a long line that wraps '.repeat(12)}")`;
    const clean = ['import sys', ...lines, 'x = "# <2>"'].join('\n');
    const code = ['import sys  # <1>', ...lines, 'x = "# <2>"  # <2> <3>'].join('\n');
    const file = await app.vault.create(
      'code-notes.md',
      `Start\n\n\`\`\`python {.numberLines emphasize-lines="32"}\n${code}\n\`\`\`\n\n1. Load.\n2. Use.\n3. More.\n`,
    );
    const { clipboard } = navigator,
      copies = [];
    clipboard.writeText = async (text) => void copies.push(text);
    try {
      const reading = (await open(file.path, 'reading')).previewMode.containerEl;
      const marks = await wait('the numbers', () => {
        const found = [...reading.querySelectorAll('pre .extended-markdown-code-note')];
        return found.length === 3 && reading.querySelector('pre .token') && found;
      });
      const text = document.createTreeWalker(reading.querySelector('pre code'), 4);
      let last;
      while (text.nextNode()) if (text.currentNode.data.trim()) last = text.currentNode;
      const range = document.createRange();
      range.selectNodeContents(last);
      const middle = ({ top, bottom }) => (top + bottom) / 2;
      const line = middle(range.getBoundingClientRect());
      // Also below a line that wraps.
      const aligned = [
        marks[1],
        [...reading.querySelectorAll('.extended-markdown-code-number')].at(-1),
        reading.querySelector('.extended-markdown-emphasized-line'),
      ].map((element) => Math.abs(middle(element.getBoundingClientRect()) - line) < 4);
      (await wait('the copy button', () => reading.querySelector('.copy-code-button'))).click();
      marks[0].dispatchEvent(new MouseEvent('mouseenter'));
      const active = [...reading.querySelectorAll('li.is-active')].map((e) => e.textContent.trim());

      const view = await open(file.path, 'live');
      const content = view.editor.cm.contentDOM;
      const shown = () =>
        [...content.querySelectorAll('.extended-markdown-code-note')].map(
          (e) => `${e.textContent} ${e.getAttribute('aria-label')}`,
        );
      view.editor.setCursor(0, 0);
      const live = await wait('the numbers in Live Preview', () => shown().length && shown());
      (await wait('the language label', () => content.querySelector('.code-block-flair'))).click();
      view.editor.setCursor(3, 0);
      const editing = await wait('the marker', () => content.textContent.includes('# <1>'));
      return {
        marks: marks.map((e) => e.textContent),
        aligned,
        active,
        live: live[0],
        editing,
        copies: [copies[0].trimEnd(), copies.at(-1)].map((copy) => copy === clean),
      };
    } finally {
      delete clipboard.writeText;
    }
  });
  assert.deepEqual(result, {
    marks: ['1', '2', '3'],
    aligned: [true, true, true],
    active: ['Load.'],
    live: '1 Load.',
    editing: true,
    copies: [true, true],
  });
}
async function blockRanges(client) {
  const result = await client.run(async () => {
    const { open, wait } = nativeTest;
    const filler = 'Filler.\n\n'.repeat(80);
    const table = '| a |\n|---|\n| 1 |\n\nTable: Two\n\n^tbl-two';
    const source = await app.vault.create(
      'range-source.md',
      `| a |\n|---|\n| 0 |\n\nTable: One\n\n^tbl-one\n\n${filler}One ^a\n\nMiddle[^n]\n\n${table}\n\nAfter\n\n- p\n    - x ^x\n    - y\n    - z ^z\n- q\n\n${filler}[^n]: Note.\n`,
    );
    const ranges = ['^a..^tbl-two', '^tbl-two..^a', '^x..^z', '^a..^none'];
    const file = await app.vault.create(
      'range-embeds.md',
      `Start\n\n${ranges.map((range) => `![[range-source#${range}]]`).join('\n\n')}\n`,
    );
    // Before that, Obsidian shows the whole note for an ID that it does not know.
    await wait('the index', () => app.metadataCache.getFileCache(source)?.blocks);
    const texts = (root) =>
      [...root.querySelectorAll('.internal-embed')].map((embed) =>
        [...embed.querySelectorAll('p, caption, td, li, h5')]
          .filter((e) => !e.closest('.footnotes') && !e.querySelector('p, li'))
          // Obsidian 1.9 shows footnote numbers in brackets.
          .map((e) => e.textContent.trim().replace(/\[(\d)\]/, '$1'))
          .join('|'),
      );
    const ready = (root, middle) =>
      wait(`the ranges with ${middle}`, () => {
        const found = texts(root);
        return found.length === 4 && found.every((t) => t) && found[1].includes(middle) && found;
      });
    const live = await open(file.path, 'live');
    live.editor.setCursor(0, 0);
    const before = await ready(live.editor.cm.contentDOM, 'Middle');
    await app.vault.process(source, (text) => text.replace('Middle', 'Changed'));
    const after = await ready(live.editor.cm.contentDOM, 'Changed');
    const reading = await ready(
      (await open(file.path, 'reading')).previewMode.containerEl,
      'Changed',
    );
    await app.workspace.openLinkText('range-source#^a..^tbl-two', file.path, false, {
      state: { mode: 'source' },
    });
    const view = app.workspace.activeLeaf.view;
    await wait('the first block', () => view.file === source && view.currentMode.getScroll() > 50);

    // The preview of a link shows the same, and `..` suggests the other block IDs.
    const { path } = file;
    const target = view.contentEl;
    const { x, y } = target.getBoundingClientRect();
    const at = { bubbles: true, ctrlKey: true, metaKey: true, clientX: x + 5, clientY: y + 5 };
    app.workspace.trigger('hover-link', {
      event: new MouseEvent('mouseover', at),
      source: 'preview',
      hoverParent: view,
      targetEl: target,
      linktext: 'range-source#^a..^tbl-two',
      sourcePath: path,
    });
    const hover = await wait('the preview of the range', () =>
      [...document.querySelectorAll('.hover-popover')].some((popover) =>
        [...popover.querySelectorAll('caption')].some((e) => e.textContent === 'Table 2: Two'),
      ),
    );
    view.hoverPopover.hide();
    const editor = (await open(path, 'live')).editor;
    const typed = '![[range-source#^a..^tbl';
    editor.setValue(typed);
    const suggest = app.workspace.editorSuggest.suggests.find((s) =>
      s.onTrigger({ line: 0, ch: typed.length }, editor, file),
    );
    suggest.context = {
      ...suggest.onTrigger({ line: 0, ch: typed.length }, editor, file),
      editor,
      file,
    };
    const items = await suggest.getSuggestions(suggest.context);
    suggest.selectSuggestion(items[1]);
    // A single block shows its number too.
    editor.setValue(`${editor.getValue()}\n\n![[range-source#^tbl-two]]\n\n`);
    editor.setCursor(4, 0);
    const single = await wait('the number of one embedded table', () =>
      [...editor.cm.contentDOM.querySelectorAll('.internal-embed')].some(
        (embed) =>
          embed.getAttribute('src').endsWith('#^tbl-two') &&
          embed.querySelector('caption')?.textContent === 'Table 2: Two',
      ),
    );
    return {
      before,
      after,
      reading,
      hover,
      single,
      suggested: [items.map(({ name }) => name), editor.getLine(0)],
    };
  });
  const expected = (middle) => {
    const range = `One|${middle}1|Table 2: Two|1`;
    return [range, range, 'x|y|z', 'Unable to find “a..none” in range-source'];
  };
  assert.deepEqual(result, {
    before: expected('Middle'),
    after: expected('Changed'),
    reading: expected('Changed'),
    hover: true,
    single: true,
    suggested: [['^tbl-one', '^tbl-two'], '![[range-source#^a..^tbl-two]]'],
  });
}
async function stoppedWorker(client) {
  const result = await client.run(async () => {
    const plugin = app.plugins.plugins[window.__EXTENDED_MARKDOWN_TEST_ID__],
      Native = window.Worker,
      workers = [];
    window.Worker = function (url) {
      workers.push(new Native(url));
      return workers.at(-1);
    };
    try {
      plugin.native.refresh();
      const analyze = (source) =>
        plugin.native.analyzeAsync(source).then(
          ({ document }) => document.source.text,
          (error) => String(error),
        );
      await analyze('First');
      const notes = [analyze('A long note.\n\n'.repeat(3000)), analyze('Next')];
      await new Promise((resolve) => setTimeout(resolve, 20));
      workers[0].onerror({ message: 'stopped' });
      const result = { notes: await Promise.all(notes), workers: workers.length };
      // A worker that never answers is stopped after 30 seconds, here after 0.3.
      const later = window.setTimeout;
      window.setTimeout = (run, ms, ...args) => later(run, ms === 30000 ? 300 : ms, ...args);
      try {
        workers.at(-1).terminate();
        result.silent = [await analyze('Silent'), await analyze('After')];
      } finally {
        window.setTimeout = later;
      }
      // Obsidian sends long notes to its worker, and the plugin sends them to its own.
      const { open, reading, wait } = nativeTest,
        file = await app.vault.create(
          'long-note.md',
          ('[Red]{.red} ' + 'text '.repeat(40) + '\n\n').repeat(200),
        ),
        before = plugin.registry.diagnostics.size,
        root = reading(await open(file.path));
      await wait('the long note', () => root.querySelector('.red'));
      return { ...result, problems: [...plugin.registry.diagnostics].slice(before) };
    } finally {
      window.Worker = Native;
    }
  });
  assert.deepEqual(result, {
    notes: ['Error: stopped', 'Next'],
    workers: 2,
    silent: ['Error: Native worker timed out', 'After'],
    problems: [],
  });
}

async function repeatedSource(client) {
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

async function calloutRanges(client) {
  const shown = await client.run(async () => {
    const { all, open, reading, wait } = nativeTest;
    const source = await app.vault.create(
      'callout-source.md',
      'Before ^b0\n\n> [!note] Title\n> One ^c1\n>\n> - a\n> - b ^i1\n>\n> > [!tip] Inner\n> > In ^n1\n> >\n> > Out ^n2\n>\n> Last ^c2\n\nAfter ^A0\n',
    );
    const ranges = [
      'c1..^c2',
      'i1..^c1',
      'n1..^n2',
      'c1..^n1',
      'b0..^c1',
      'c2..^a0',
      'c2..^c2',
      'c1',
      'I1',
      'n2',
    ];
    const file = await app.vault.create(
      'callout-ranges.md',
      ranges.map((range) => `![[callout-source#^${range}]]`).join('\n\n'),
    );
    await wait('the index', () => app.metadataCache.getFileCache(source)?.blocks?.c2);
    const texts = (root) =>
      all(root, '.internal-embed').map((embed) =>
        [...embed.querySelectorAll('p, li, .callout-title-inner, h5')]
          .map((e) => (e.matches('.callout-title-inner') ? `[${e.textContent}]` : e.textContent))
          .join('|'),
      );
    const root = reading(await open(file.path));
    const embeds = await wait('the ranges', () => {
      const found = texts(root);
      return found.length === 10 && found.every((t) => t && !t.includes('Unable')) && found;
    });

    // A link opens the note at the block, and `..` suggests its ID.
    const view = await open(source.path, 'source');
    const lines = [];
    for (const [link, from] of [
      ['callout-source#^n2', file],
      ['callout-source#^i1..^n1', file],
      ['#^c1', source],
    ]) {
      view.editor.setCursor(0, 0);
      await app.workspace.openLinkText(link, from.path, false);
      lines.push(app.workspace.activeLeaf.view.editor.getCursor().line);
    }
    // The hover preview shows only the block.
    const previews = [];
    for (const id of ['c1', 'i1', 'n2']) {
      const { view } = app.workspace.activeLeaf,
        target = view.contentEl.createEl('a', { text: id }),
        { x, y } = target.getBoundingClientRect(),
        at = { bubbles: true, ctrlKey: true, metaKey: true, clientX: x + 1, clientY: y + 1 };
      app.workspace.trigger('hover-link', {
        event: new MouseEvent('mouseover', at),
        source: 'preview',
        hoverParent: view,
        targetEl: target,
        linktext: `callout-source#^${id}`,
        sourcePath: file.path,
      });
      let last;
      await wait(`the preview of ${id}`, () => {
        const text = document.querySelector('.hover-popover .markdown-preview-view')?.innerText;
        const settled = text?.trim() && text === last && !text.includes('Unable');
        last = text;
        return settled;
      }).catch((error) => {
        throw Error(`${error.message}: ${last}`);
      });
      previews.push(last.trim());
      view.hoverPopover.hide();
      target.remove();
    }
    const editor = (await open(file.path, 'source')).editor,
      typed = '![[callout-source#^b0..^';
    editor.setValue(typed);
    const at = { line: 0, ch: typed.length },
      suggest = app.workspace.editorSuggest.suggests.find((s) => s.onTrigger(at, editor, file));
    const items = await suggest.getSuggestions({
      ...suggest.onTrigger(at, editor, file),
      editor,
      file,
    });
    // Obsidian's own list has them too.
    const native = async (typed) => {
      editor.setValue(typed);
      const at = { line: 0, ch: typed.length },
        links = app.workspace.editorSuggest.suggests.find((s) => s.onTrigger(at, editor, file));
      links.context = { ...links.onTrigger(at, editor, file), editor, file };
      const found = await links.getSuggestions(links.context);
      const root = createDiv();
      for (const item of found) links.renderSuggestion(item, root.createDiv());
      return { links, found, text: root.innerText || root.textContent };
    };
    const all4 = await native('[[callout-source#^');
    const { links, found } = await native('[[callout-source#^n1');
    links.selectSuggestion(found[0], new KeyboardEvent('keydown'));
    const chosen = [all4.found.map(({ node }) => node.id ?? ''), found.length, editor.getValue()];
    return {
      embeds,
      lines,
      previews,
      chosen,
      items: items.map(({ name, text }) => `${name} ${text}`),
    };
  });
  const inner = '[Inner]|In';
  assert.deepEqual(shown.embeds, [
    `One|a|b|${inner}|Out|Last`,
    'One|a|b',
    'In|Out',
    `One|a|b|${inner}`,
    'Before|[Title]|One',
    // Obsidian gives the last ID in a callout to the whole callout.
    `[Title]|One|a|b|${inner}|Out|Last|After`,
    `[Title]|One|a|b|${inner}|Out|Last`,
    'One',
    'b',
    'Out',
  ]);
  assert.deepEqual(shown.chosen, [
    // The one that Obsidian lists for the callout comes first.
    ['b0', 'c2', 'A0', 'c1', 'i1', 'n1', 'n2'],
    1,
    '[[callout-source#^n1]]',
  ]);
  assert.deepEqual(shown.previews, ['One', 'b', 'Out']);
  assert.deepEqual(shown.lines, [11, 6, 3]);
  assert.deepEqual(shown.items, [
    '^c2 [!note] Title One ^c1 - a - b ^i1 [!tip] Inner In ^n1 Out ^n2 Last ^c2',
    '^c1 One ^c1',
    '^i1 - b ^i1',
    '^n1 In ^n1',
    '^n2 Out ^n2',
    '^a0 After ^A0',
  ]);
}
async function nestedValues(client) {
  const result = await client.run(async () => {
    const { open, wait } = nativeTest;
    const table = (value, id) => `| Name | Count |\n| --- | --- |\n| Sum | ${value} |\n\n^${id}`;
    await app.vault.create('nested-a.md', table('**5**', 'a'));
    const cycle = ['x', 'y'].map((id, at) => table(`![[#^${'yx'[at]}:Sum.Count]]`, id));
    const file = await app.vault.create(
      'nested-values.md',
      [
        'All ![[#^b:Sum.Count]] and ![[#^x:Sum.Count]].',
        table('![[nested-a#^a:Sum.Count]]', 'b'),
        ...cycle,
        'Line\n\n'.repeat(60),
      ].join('\n\n'),
    );
    await wait('the index', () => app.metadataCache.getFileCache(file)?.embeds);
    const shown = {};
    for (const mode of ['live', 'reading']) {
      const view = await open(file.path, mode);
      if (mode === 'live') view.editor.setCursor(1, 0);
      const root = mode === 'live' ? view.editor.cm.contentDOM : nativeTest.reading(view);
      const values = () =>
        [...(mode === 'live' ? root.querySelectorAll('.cm-line') : nativeTest.all(root, 'p'))]
          .find((e) => e.textContent.startsWith('All '))
          ?.textContent.replace(/\s+/g, ' ');
      const has = (text) =>
        wait(`${text} in ${mode}`, () => values()?.includes(text)).catch((e) => {
          throw Error(e.message + ': ' + values());
        });
      await has('All 5');
      const a = app.vault.getFileByPath('nested-a.md');
      await app.vault.process(a, (text) => text.replace('**5**', '**6**'));
      await has('All 6');
      shown[mode] = values();
      await app.vault.process(a, (text) => text.replace('**6**', '**5**'));
    }
    // A link to a cell opens the note at its table.
    const view = await open(file.path, 'source');
    view.editor.setCursor(view.editor.lastLine(), 0);
    await app.workspace.openLinkText('#^x:Sum.Count', file.path, false);
    shown.line = view.editor.getLine(view.editor.getCursor().line);
    shown.at = view.editor.getCursor().line;
    return shown;
  });
  // Tables that show each other end in a link.
  const values = 'All 6 and ^y:Sum.Count.';
  assert.deepEqual(result, { live: values, reading: values, line: '| Name | Count |', at: 8 });
}

async function propertyRenames(client) {
  const state = await client.run(async () => {
    const source = await app.vault.create('fees.md', '---\nprice: 40\n---\nOwn ![[#:price]].');
    const file = await app.vault.create('uses-fees.md', 'A ![[fees#:price|x]] `![[fees#:price]]`');
    await nativeTest.wait('the embeds', () => app.metadataCache.getFileCache(file)?.embeds);
    const view = await nativeTest.open(source.path, 'live');
    const key = await nativeTest.wait('the Properties panel', () =>
      view.containerEl.querySelector('.metadata-property-key-input'),
    );
    key.focus();
    key.value = 'cost';
    key.dispatchEvent(new Event('input', { bubbles: true }));
    key.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    key.blur();
    const until = (name) =>
      nativeTest.wait(
        name,
        async () =>
          (await app.vault.read(file)) === `A ![[fees#:${name}|x]] \`![[fees#:price]]\`` &&
          view.editor.getValue() === `---\n${name}: 40\n---\nOwn ![[#:${name}]].`,
      );
    await until('cost');
    // Obsidian's list of all properties, and other plugins, change the file.
    await app.fileManager.processFrontMatter(source, (properties) => {
      properties.total = properties.cost;
      delete properties.cost;
    });
    return until('total');
  });
  assert.equal(state, true);
}
async function continuedNumbering(client) {
  const result = await client.run(async () => {
    const { open, wait } = nativeTest;
    const note = (previous, body) =>
      `---\nnumberSections: true\n${previous ? `continues: "[[${previous}]]"\n` : ''}---\n${body}\n`;
    const figure = (id) => `![Cap ${id}](a.png){#fig:${id}}`;
    const add = (name, text) => app.vault.create(`${name}.md`, text);
    const one = await add('part-1', note('', `# One\n\n${figure('a')}\n\n${figure('b')}`));
    const two = await add('part-2', note('part-1', `# Two\n\n${figure('c')}\n\nSee [@fig:c].`));
    const three = await add(
      'part-3',
      note('part-2', `# Three\n\n> [!note] T\n> Text\n\n^fig-d\n\nSee [[#^fig-d]].`),
    );
    await app.vault.createFolder('parts');
    const inner = await add('parts/part-4', note('../part-3', '# Four'));
    const links = await add('part-links', 'Start\n\nSee [[part-3#^fig-d]].\n\n![[part-3]]');
    await wait('the index', () => app.metadataCache.getFileCache(links)?.embeds);
    const text = (view) =>
      (view.getMode() === 'source'
        ? view.editor.cm.contentDOM
        : view.previewMode.containerEl
      ).textContent.replace(/\s+/g, ' ');
    const shows = (name, view, ...parts) =>
      wait(`${name}: ${parts.join(', ')}`, () => parts.every((part) => text(view).includes(part)));
    const leaf = app.workspace.activeLeaf;
    // Live Preview shows the source of the heading at the cursor, without its number.
    const openAway = async (path, mode) => {
      const view = await open(path, mode);
      if (mode === 'live') view.editor.setCursor(view.editor.lastLine(), 0);
      return view;
    };
    for (const mode of ['reading', 'live']) {
      await shows(`part 2 in ${mode}`, await openAway(two.path, mode), 'Figure 3', '2 Two');
      await shows(`part 3 in ${mode}`, await openAway(three.path, mode), 'Figure 4', '3 Three');
      await shows(`links in ${mode}`, await open(links.path, mode), 'part-3 > Figure 4', '3 Three');
    }
    await shows('a link from a folder', await openAway(inner.path, 'live'), '4 Four');
    // All of them follow an unsaved edit in the first note.
    const first = await open(one.path, 'live');
    const panes = [];
    for (const [file, mode] of [
      [two, 'preview'],
      [three, 'source'],
      [links, 'preview'],
      [links, 'source'],
    ]) {
      const pane = app.workspace.getLeaf('split');
      await pane.openFile(file, { state: { mode, source: false } });
      panes.push(pane);
    }
    try {
      const all = (number, section) =>
        Promise.all([
          shows('part 2', panes[0].view, `Figure ${number}`, `${section - 1} Two`),
          shows('part 3', panes[1].view, `Figure ${number + 1}`),
          shows('links', panes[2].view, `part-3 > Figure ${number + 1}`, `${section} Three`),
          shows('live links', panes[3].view, `part-3 > Figure ${number + 1}`, `${section} Three`),
        ]);
      await all(3, 3);
      const outline = app.workspace.getLeaf('split');
      panes.push(outline);
      await outline.setViewState({ type: 'outline' });
      // It shows the active note.
      app.workspace.setActiveLeaf(panes[0], { focus: true });
      const outlined = (number) =>
        wait(`Outline number ${number}`, () =>
          outline.view.containerEl.querySelector(
            `[data-extended-markdown-outline-number="${number}"]`,
          ),
        );
      await outlined(2);
      const { editor } = first;
      editor.replaceRange(`\n# More\n\n${figure('x')}\n`, { line: editor.lastLine(), ch: 0 });
      await all(4, 4);
      await outlined(3);
      // A new name keeps the numbers, and a loop starts at 1 instead of hanging.
      await first.save();
      app.vault.setConfig('alwaysUpdateLinks', true);
      await app.fileManager.renameFile(one, 'part-0.md');
      await wait('the updated link', async () =>
        (await app.vault.read(two)).includes('[[part-0]]'),
      );
      await all(4, 4);
      const problem = async () =>
        app.plugins.plugins['extended-markdown'].previous.problem(await app.vault.read(two));
      if (await problem()) throw Error('A problem is reported for a working link');
      await app.fileManager.processFrontMatter(one, (properties) => {
        properties.continues = '[[part-3]]';
      });
      await shows('a loop', panes[0].view, 'Figure 1');
      await wait('the reported loop', async () => (await problem())?.includes('part-3.md'));
      return true;
    } finally {
      app.vault.setConfig('alwaysUpdateLinks', false);
      for (const pane of panes) pane.detach();
      app.workspace.setActiveLeaf(leaf);
    }
  });
  assert.equal(result, true);
}
async function tableValues(client) {
  const setup = await client.run(async () => {
    const pipe = '| Region | Count |\n| --- | --- |\n| North | **11** |\n| Total | 23 |\n\n^pipe';
    const grid =
      '+-----+-----+\n| A   | B   |\n+=====+=====+\n| x   | 1   |\n+-----+-----+\n\n^grid';
    const multiline =
      '-------------\n A      B\n------ ------\n x      1\n\n y      2\n-------------\n\n^multi';
    const caption = '| a | b |\n|---|---|\n| c | d |\n\nTable: Cap\n\n^cap';
    await app.vault.create(
      'cells.md',
      ['Start', pipe, grid, multiline, caption, 'Own ![[#^pipe:Total.Count]].'].join('\n\n'),
    );
    const text =
      'All ![[cells#^pipe:Total.Count]], ![[cells#^pipe:north.count]] ![[cells#^grid:x.B]] ![[cells#^multi:y.B]] ![[cells#^cap:c.b]] ![[cells#^pipe:Nope.Count]].';
    const file = await app.vault.create('table-values.md', `Start\n\n${text}\n`);
    window.shownValues = (view) => {
      const root =
        view.getMode() === 'source' ? view.editor.cm.contentDOM : view.previewMode.containerEl;
      return [...root.querySelectorAll('.extended-markdown-value')].map((e) =>
        e.textContent.trim(),
      );
    };
    const shown = {};
    for (const mode of ['reading', 'live']) {
      const view = await nativeTest.open(file.path, mode);
      shown[mode] = await nativeTest.wait('the values', () => {
        const values = shownValues(view);
        return values.length === 6 && values.every(Boolean) && values;
      });
      const root = mode === 'live' ? view.editor.cm.contentDOM : view.previewMode.containerEl;
      shown[mode].push(root.querySelectorAll('.extended-markdown-value strong').length);
    }
    const { editor } = app.workspace.activeLeaf.view;
    const line = editor.lastLine(),
      typed = '![[cells#^pipe:tot';
    editor.replaceRange(typed, { line, ch: 0 });
    const suggest = app.workspace.editorSuggest.suggests.find((s) =>
      s.onTrigger({ line, ch: typed.length }, editor, file),
    );
    shown.suggested = await suggest.getSuggestions({
      ...suggest.onTrigger({ line, ch: typed.length }, editor, file),
      editor,
      file,
    });
    editor.replaceRange('', { line, ch: 0 }, { line, ch: typed.length });
    const view = await nativeTest.open('cells.md', 'live');
    view.editor.focus();
    view.editor.setCursor(view.editor.offsetToPos(view.editor.getValue().indexOf('Total') + 5));
    return shown;
  });
  const values = ['23', '11', '1', '2', 'd', 'No value for cells > pipe:Nope.Count', 1];
  assert.deepEqual(setup, {
    reading: values,
    live: values,
    suggested: [{ name: 'Total.Count', text: '23' }],
  });
  // Typed in the cell, like a person does. Obsidian aligns the table at each key.
  for (const text of ['ed', ' sum']) await client.send('Input.insertText', { text });
  const renamed = () =>
    client.run(async () => {
      const file = app.vault.getFileByPath('table-values.md');
      await nativeTest.wait('the new row name', async () =>
        (await app.vault.read(file)).includes('![[cells#^pipe:Totaled sum.Count]]'),
      );
      const { editor } = app.workspace.activeLeaf.view;
      return [await app.vault.read(file), editor.getValue().split('\n').at(-1)];
    });
  assert.deepEqual(await renamed(), [
    'Start\n\nAll ![[cells#^pipe:Totaled sum.Count]], ![[cells#^pipe:north.count]] ![[cells#^grid:x.B]] ![[cells#^multi:y.B]] ![[cells#^cap:c.b]] ![[cells#^pipe:Nope.Count]].\n',
    'Own ![[#^pipe:Totaled sum.Count]].',
  ]);
  // A row that moves or a new row keeps its name.
  const moved = await client.run(async () => {
    app.commands.executeCommandById('editor:table-row-up');
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const view = await nativeTest.open('table-values.md', 'reading');
    return nativeTest.wait('the moved value', () => {
      const found = shownValues(view);
      return found.length === 6 && found[0] === '23' && found.slice(0, 2);
    });
  });
  assert.deepEqual(moved, ['23', '11']);
}
async function marginNotes(client) {
  const state = await client.run(async () => {
    const file = await app.vault.create(
      'margin-notes.md',
      [
        '---\nfootnotes: margin\n---\nStart',
        'First[^a] and second^[The *second* note, which is long enough to need several lines.].',
        '- Third[^b] in a list',
        'Text.',
        '[^a]: The first note, which is also long enough to need several lines.',
        '[^b]: The third note.',
        'End',
      ].join('\n\n'),
    );
    const shown = {};
    for (const mode of ['reading', 'live']) {
      const view = await nativeTest.open(file.path, mode);
      const root = mode === 'live' ? view.editor.cm.contentDOM : view.previewMode.containerEl;
      const leaf = view.containerEl;
      const visible = (selector) =>
        [...root.querySelectorAll(selector)].filter((node) => node.getClientRects().length);
      const notes = () => visible('.extended-markdown-margin-note');
      await nativeTest.wait('three notes in the margin', () => {
        const found = notes();
        return found.length === 3 && found.every((note) => note.textContent.length > 5);
      });
      const boxes = notes().map((note) => note.getBoundingClientRect());
      const line = [...root.querySelectorAll('p, .cm-line')].find((node) =>
        node.textContent.startsWith('First'),
      );
      const range = document.createRange();
      range.selectNode(line.firstChild);
      const text = range.getBoundingClientRect();
      const bullet = [...root.querySelectorAll('.list-bullet')].at(-1).getBoundingClientRect();
      const item = notes().at(-1).closest('li, .cm-line').getBoundingClientRect();
      shown[mode] = {
        bullet: Math.abs(bullet.top - item.top) < 8,
        notes: notes().map((note) => note.textContent.replace(/\s+/g, ' ')),
        beside: boxes.every(
          (box) =>
            box.left >= line.getBoundingClientRect().right - 10 &&
            box.right <= leaf.getBoundingClientRect().right,
        ),
        level: Math.abs(boxes[0].top - text.top) < 8,
        apart: boxes.every((box, index) => !index || box.top >= boxes[index - 1].bottom),
        footer: visible('.footnotes li').length,
      };
      // A narrow pane has no margin.
      leaf.style.width = '500px';
      await nativeTest.wait('the notes to leave the margin', () => !notes().length);
      shown[mode].narrow = visible('.footnotes li').length;
      leaf.style.width = '';
    }
    return shown;
  });
  const expected = {
    notes: [
      '1The first note, which is also long enough to need several lines.',
      '2The second note, which is long enough to need several lines.',
      '3The third note.',
    ],
    bullet: true,
    beside: true,
    level: true,
    apart: true,
    footer: 0,
  };
  assert.deepEqual(state, {
    reading: { ...expected, narrow: 3 },
    live: { ...expected, narrow: 0 },
  });
}
async function mergedCells(client) {
  const cells = () =>
    client.run(() => {
      const view = app.workspace.activeLeaf.view;
      const root =
        view.getMode() === 'source' ? view.editor.cm.contentDOM : view.previewMode.containerEl;
      return [...root.querySelector('table').rows].map((row) =>
        [...row.cells]
          .filter((cell) => cell.getClientRects().length)
          .map((cell) => `${cell.innerText.trim()}:${cell.rowSpan}x${cell.colSpan}`)
          .join(' '),
      );
    });
  const until = async (expected) => {
    for (let tries = 0; ; tries++) {
      const actual = await cells();
      if (tries === 60 || JSON.stringify(actual) === JSON.stringify(expected))
        return assert.deepEqual(actual, expected);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  const show = (mode) =>
    client.run(async (mode) => {
      const source =
        'Start\n\n| a | < | b |\n| - | - | - |\n| x | < | 1 |\n| ^ | < | 2 |\n| \\^ | y | z |\n\nEnd';
      const file =
        app.vault.getFileByPath('merged.md') ?? (await app.vault.create('merged.md', source));
      await nativeTest.open(file.path, mode);
    }, mode);
  const merged = ['a:1x2 b:1x1', 'x:2x2 1:1x1', '2:1x1', '^:1x1 y:1x1 z:1x1'];
  await show('reading');
  await until(merged);
  await show('live');
  await until(merged);
  const cursor = (text, offset = 0) =>
    client.run(
      ({ text, offset }) => {
        const { editor } = app.workspace.activeLeaf.view;
        editor.focus();
        editor.setCursor(editor.offsetToPos(editor.getValue().indexOf(text) + offset));
      },
      { text, offset },
    );
  await cursor('| ^ | <', 7);
  await until(['a:1x1 <:1x1 b:1x1', 'x:1x1 <:1x1 1:1x1', '^:1x1 <:1x1 2:1x1', '^:1x1 y:1x1 z:1x1']);
  await client.send('Input.insertText', { text: 'new' });
  // A click outside the table ends the edit.
  const outside = await client.run(() => {
    const lines = [...app.workspace.activeLeaf.view.editor.cm.contentDOM.children];
    const { left, top, height } = lines
      .find((line) => line.textContent === 'End')
      .getBoundingClientRect();
    return { x: left + 10, y: top + height / 2 };
  });
  for (const type of ['mousePressed', 'mouseReleased'])
    await client.send('Input.dispatchMouseEvent', {
      type,
      ...outside,
      button: 'left',
      clickCount: 1,
    });
  // Without the `<`, the row no longer joins the cell above it.
  await until(['a:1x2 b:1x1', 'x:1x2 1:1x1', '^:1x1 <new:1x1 2:1x1', '^:1x1 y:1x1 z:1x1']);
}
async function nativeCaptions(client) {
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

async function readingNumbering() {
  const { open, reading, wait, all, labels, targets, defs, refs, inView } = nativeTest;
  const view = await open('numbering.md');
  const root = reading(view);
  await wait('localized Bengali, Arabic and Roman lists', () =>
    ['beng', 'arab', 'roman'].every((system) =>
      root.querySelector(`ol[data-extended-markdown-system="${system}"]`),
    ),
  );
  await wait('the repeated localized reference', () => labels(root).includes('১-১'));
  const links = all(root, refs);
  const ids = targets(root);
  const lastRepeat = links[1];
  const definition = ids.get(lastRepeat.hash.slice(1));
  const back = all(definition, 'a.footnote-backref').at(-1);
  const click = (link) =>
    !link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  const forwardHandled = click(lastRepeat);
  await wait('the footnote destination to be revealed', () => inView(root, definition));
  const backHandled = click(back);
  await wait('the repeated reference to be revealed', () => inView(root, lastRepeat));
  const result = {
    lists: all(root, 'ol[data-extended-markdown-system]').map((ol) => [
      ol.dataset.extendedMarkdownSystem,
      ol.start,
      ol.children.length,
    ]),
    rtl: getComputedStyle(root.querySelector('ol[data-extended-markdown-system="arab"] li'))
      .direction,
    sharedCounters: ['beng', 'arab'].every((system) => {
      const list = root.querySelector(`ol[data-extended-markdown-system="${system}"]`);
      return (
        list.style.listStyleType.startsWith(`extended-markdown-n-${system}-`) &&
        [...list.children].every(
          (item) =>
            !item.style.listStyleType &&
            getComputedStyle(item).listStyleType === list.style.listStyleType,
        )
      );
    }),
    references: labels(root),
    definitions: all(root, defs).length,
    forward: forwardHandled && links.every((link) => ids.has(link.hash.slice(1))),
    backward:
      backHandled && all(root, '.footnote-backref').every((link) => ids.has(link.hash.slice(1))),
  };
  const pane = app.workspace.getLeaf('split', 'vertical');
  const sourceView = await open('numbering.md', 'live', pane);
  const editor = sourceView.editor;
  const source = editor.getValue();
  const marker = editor.offsetToPos(source.indexOf('5. First item'));
  const bengaliStart = () => root.querySelector('ol[data-extended-markdown-system="beng"]')?.start;
  try {
    editor.replaceRange('8', marker, { ...marker, ch: marker.ch + 1 });
    await wait(
      'native Reading View to render the unsaved split-pane edit',
      () => bengaliStart() === 8,
    );
    editor.undo();
    await wait('native Reading View to render the undo', () => bengaliStart() === 5);
  } finally {
    await nativeTest.restore(sourceView, source);
    pane.detach();
  }
  return result;
}
function checkNumbering(result) {
  assert.deepEqual(result, {
    lists: [
      ['beng', 5, 3],
      ['arab', 5, 2],
      ['roman', 12, 2],
    ],
    rtl: 'rtl',
    sharedCounters: true,
    references: ['১', '১-১', '٢', '٣'],
    definitions: 3,
    forward: true,
    backward: true,
  });
}

async function liveNumbering() {
  const { open, editor: content, all, wait } = nativeTest;
  const view = await open('numbering.md', 'live');
  const editor = view.editor;
  const source = editor.getValue();
  const first = editor.offsetToPos(source.indexOf('5. First item'));
  const markers = () =>
    all(content(view), '.extended-markdown-editor-list').map((el) => el.textContent);
  const select = (line, ch) => editor.setCursor({ line, ch });
  try {
    select(0, 0);
    await wait('Bengali list markers', () => markers().includes('৬.'));
    const initial = markers().slice(0, 3);
    const repeat = all(content(view), '.extended-markdown-editor-footnote').map(
      (el) => el.textContent,
    );
    select(first.line, 1);
    await wait('the original Markdown marker', () =>
      content(view).textContent.includes('5. First item'),
    );
    editor.replaceRange('8', first, { ...first, ch: 1 });
    select(0, 0);
    await wait('renumbered Bengali list', () => markers().includes('৯.'));
    const edited = markers().slice(0, 3);
    editor.undo();
    await wait('undo restoring the original source', () => editor.getValue() === source);
    select(0, 0);
    await wait('undo restoring localized numbering', () => markers().includes('৬.'));
    editor.redo();
    await wait('redo restoring the edited source', () =>
      editor.getLine(first.line).startsWith('8.'),
    );
    editor.undo();
    const definition = editor.offsetToPos(source.indexOf('[^arabic]:'));
    editor.scrollIntoView({ from: definition, to: definition }, true);
    const footnote = await wait('the Arabic definition marker in Live Preview', () =>
      all(content(view), '.extended-markdown-editor-definition').find(
        (marker) => marker.textContent === '٢',
      ),
    );
    const literal = content(view).textContent.includes('[2] remains literal');
    const raw = await open('numbering.md', 'source');
    await wait(
      'Source mode clearing list decorations',
      () => !content(raw).querySelector('.extended-markdown-editor-list'),
    );
    return {
      initial,
      repeat: repeat.slice(0, 2),
      edited,
      definition: footnote.textContent,
      literal,
      restored: raw.editor.getValue() === source,
    };
  } finally {
    await nativeTest.restore(view, source);
  }
}
function checkLiveNumbering(result) {
  assert.deepEqual(result, {
    initial: ['৫.', '৬.', '৭.'],
    repeat: ['[১]', '[১-১]'],
    edited: ['৮.', '৯.', '১০.'],
    definition: '٢',
    literal: true,
    restored: true,
  });
}

async function checkNativeFootnoteHover(client) {
  const { file, source } = await client.run(async () => {
    const { open, wait } = nativeTest;
    const view = await open('numbering.md', 'live');
    view.editor.setCursor({ line: 0, ch: 0 });
    await wait('the native footnote index', () =>
      app.metadataCache.getFileCache(view.file)?.footnotes?.some(({ id }) => id === '42'),
    );
    return { file: view.file.path, source: view.editor.getValue() };
  });
  const move = (x, y) => client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  const hover = async () => {
    const { x, y } = await client.run(async () => {
      const { wait, editor } = nativeTest;
      const view = app.workspace.activeLeaf.view;
      const findMarker = () =>
        [...editor(view).querySelectorAll('.extended-markdown-editor-footnote')].find(
          (el) => el.textContent === '[১]',
        );
      (await wait('the named footnote marker', findMarker)).scrollIntoView({ block: 'center' });
      return wait('the rendered footnote under the pointer', () => {
        const marker = findMarker();
        if (!marker) return;
        const { left, top, width, height } = marker.getBoundingClientRect();
        const x = left + width / 2,
          y = top + height / 2;
        if (marker.contains(document.elementFromPoint(x, y))) return { x, y };
      });
    });
    await move(x, y);
  };
  try {
    await hover();
    await client.run(async () => {
      await nativeTest.wait('Obsidian’s named-footnote preview', () =>
        [...document.querySelectorAll('.hover-popover')].some(
          (el) =>
            el.textContent.includes('Bengali definition.') &&
            !el.querySelector('.extended-markdown-footnote-preview'),
        ),
      );
    });
    await move(0, 0);
    await client.run(() => {
      const { editor } = app.workspace.activeLeaf.view;
      const definition = editor.offsetToPos(editor.getValue().indexOf('Bengali definition.'));
      editor.replaceRange('Unsaved ', definition);
      editor.setCursor({ line: 0, ch: 0 });
    });
    await hover();
    await client.run(async () => {
      await nativeTest.wait('the unsaved definition in the fallback preview', () =>
        [...document.querySelectorAll('.extended-markdown-footnote-preview')].some((el) =>
          el.textContent.includes('Unsaved Bengali definition.'),
        ),
      );
    });
  } finally {
    await move(0, 0);
    await client.run(
      async (file, source) => {
        const view = app.workspace.activeLeaf.view;
        if (view.file?.path === file) await nativeTest.restore(view, source);
      },
      file,
      source,
    );
  }
}

async function boundaries() {
  const { open, reading, all, labels, defs, wait } = nativeTest;
  const root = reading(await open('boundaries.md'));
  await wait('localized repeated reference', () => labels(root).includes('١-١'));
  return {
    refs: labels(root),
    definitions: all(root, defs).length,
    literal: root.textContent.includes('[2] remains literal'),
    code: all(root, 'code').some((node) => node.textContent === '[^code]'),
    list: root.querySelector(`${defs} ol`)?.start,
  };
}
function checkBoundaries(result) {
  assert.deepEqual(result, {
    refs: ['١', '١-١'],
    definitions: 1,
    literal: true,
    code: true,
    list: 5,
  });
}

async function embeds() {
  const { open, reading, editor, all, wait, labels, targets, refs } = nativeTest;
  const leaf = app.workspace.activeLeaf;
  const read = await open('embeds.md', 'reading', leaf);
  const other = app.workspace.getLeaf('split');
  const inspect = async (root, mode) => {
    const sections = () => all(root, '.internal-embed[src="embed-source#Selected"]');
    const item = () => all(root, '.internal-embed[src="embed-source#^selected-item"] li')[0];
    await wait(
      `${mode} embeds and source ordinals`,
      () =>
        sections().length === 2 &&
        sections().every((section) => labels(section).includes('২-১')) &&
        item()?.getAttribute('value') === '6',
    );
    const ids = targets(root);
    const examples = sections().map((section) => {
      const reference = section.querySelector('a[data-extended-markdown-example-reference]');
      const target = section.querySelector('[data-extended-markdown-example-label]');
      return reference && target?.id === decodeURIComponent(reference.hash.slice(1))
        ? target.id
        : undefined;
    });
    return {
      sections: sections().map((section) => labels(section)),
      item: item().getAttribute('value'),
      navigation: all(root, refs).every((link) => ids.has(link.hash.slice(1))),
      scopedExamples: examples.every(Boolean) && new Set(examples).size === 2,
      uniqueTargets:
        new Set(all(root, '[data-footnote-id]').map((el) => el.dataset.footnoteId)).size ===
        all(root, '[data-footnote-id]').length,
    };
  };
  try {
    const live = await open('embeds.md', 'live', other);
    // A cursor on an embed intentionally reveals its source; keep it on the heading.
    live.editor.setCursor({ line: 0, ch: 0 });
    return {
      reading: await inspect(reading(read), 'Reading View'),
      live: await inspect(editor(live), 'Live Preview'),
    };
  } finally {
    other.detach();
  }
}
function checkEmbeds({ reading, live }) {
  const expected = {
    sections: [
      ['২', '২-১'],
      ['২', '২-১'],
    ],
    item: '6',
    navigation: true,
    scopedExamples: true,
    uniqueTargets: true,
  };
  assert.deepEqual(reading, expected);
  assert.deepEqual(live, expected);
}

async function syntax() {
  const { open, reading, wait, all } = nativeTest;
  const view = await open('syntax.md');
  const root = reading(view);
  await wait(
    'the table of contents and styled paragraph',
    () =>
      root.querySelector('nav.extended-markdown-toc a') && root.querySelector('.styled.important'),
  );
  const content = {
    attribute: root.querySelector('.styled.important')?.title,
    emphasis: root.querySelector('strong.important')?.textContent,
    links: !!root.querySelector('.outer > .inner a.internal-link[data-href="properties"]'),
    scripts: all(root, '.inner sub, .inner sup').map((el) => el.textContent),
    image: all(root, '.image-embed').find((node) => node.style.width)?.style.width,
    figure: root.querySelector('figure figcaption')?.textContent,
    caption: root.querySelector('table caption')?.textContent,
    contents: all(root, 'nav.extended-markdown-toc a').map((link) => link.textContent),
    raw: ['{.', '{{TOC}}', '[@fig:sample]'].filter((token) => root.textContent.includes(token)),
  };
  await wait('native heading metadata', () =>
    app.metadataCache
      .getFileCache(view.file)
      ?.headings?.some((heading) => heading.heading === 'Overview'),
  );
  const toc = all(root, 'nav.extended-markdown-toc a');
  const overview = toc.find((link) => link.textContent.endsWith('Overview'));
  const duplicates = toc.filter((link) => link.textContent.endsWith('Repeated title'));
  const original = view.setEphemeralState;
  const hadOwn = Object.hasOwn(view, 'setEphemeralState');
  const workspace = app.workspace;
  const openLinkText = workspace.openLinkText;
  const hadOpenLinkText = Object.hasOwn(workspace, 'openLinkText');
  const links = [];
  workspace.openLinkText = function (...args) {
    links.push(args);
    return openLinkText.apply(this, args);
  };
  const requests = [];
  view.setEphemeralState = function (state) {
    requests.push({ ...state });
    return original.call(this, state);
  };
  try {
    for (const link of [overview, duplicates.at(-1)]) {
      const id = decodeURIComponent(link.hash.slice(1));
      const target = root.ownerDocument.getElementById(id);
      target?.removeAttribute('id');
      try {
        link.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true }));
      } finally {
        if (target) target.id = id;
      }
    }
  } finally {
    if (hadOwn) view.setEphemeralState = original;
    else delete view.setEphemeralState;
    if (hadOpenLinkText) workspace.openLinkText = openLinkText;
    else delete workspace.openLinkText;
  }
  const headings = app.metadataCache.getFileCache(view.file).headings;
  const navigation = {
    uniqueHeading: links.some(([link, from]) => link === '#Overview' && from === view.file.path),
    duplicateHeading:
      !links.some(([link]) => link === '#Repeated title') &&
      requests.some(
        ({ line, subpath }) =>
          !subpath &&
          line ===
            headings.filter(({ heading }) => heading === 'Repeated title').at(-1)?.position.start
              .line,
      ),
  };
  const live = await open('syntax.md', 'live');
  const editor = live.editor;
  const source = editor.getValue();
  const width = () =>
    [...live.containerEl.querySelectorAll('.image-embed')].find((node) =>
      node.getAttribute('alt')?.includes('%'),
    )?.style.width;
  const start = editor.offsetToPos(source.indexOf('50%'));
  const end = { ...start, ch: start.ch + 3 };
  editor.scrollIntoView({ from: start, to: end }, true);
  await wait('the initial Live Preview image size', () => width() === '50%');
  const plugin = app.plugins.plugins[window.__EXTENDED_MARKDOWN_TEST_ID__];
  try {
    editor.replaceRange('65%', start, end);
    await wait('the updated Live Preview image size', () => width() === '65%');
    editor.undo();
    await wait('Live Preview image size after undo', () => width() === '50%');
  } finally {
    if (editor.getValue() !== source) editor.setValue(source);
    await live.save();
  }
  if (live.containerEl.querySelector('.image-embed .image-resize-corner')) {
    const markdown = 'Image\n\n![Diagram|10remx8rem](sample.svg)';
    const scratch = await app.vault.create('relative-image-check.md', markdown);
    const imageView = await open(scratch.path, 'live', live.leaf);
    const editor = imageView.editor;
    try {
      editor.setCursor({ line: 0, ch: 0 });
      const getImage = () =>
        Array.from(imageView.containerEl.querySelectorAll('.image-embed')).find(
          (embed) =>
            embed.getAttribute('alt') === 'Diagram|10remx8rem' &&
            embed.querySelector('img')?.clientWidth,
        );
      const embed = await wait('the relative Markdown image at its original width', getImage);
      const img = embed.querySelector('img');
      const [major, minor] = window.__EXTENDED_MARKDOWN_TEST_API__.apiVersion
        .split('.')
        .map(Number);
      if (major > 1 || minor >= 13) {
        img.click();
        editor.cm.contentDOM.dispatchEvent(
          new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }),
        );
        const grown = /\[Diagram\|([\d.]+)remx8rem\]\(sample\.svg\)/.exec(editor.getValue());
        if (!grown || Number(grown[1]) <= 10)
          throw Error('Keyboard resizing lost relative dimensions: ' + editor.getValue());
        editor.undo();
        if (editor.getValue() !== markdown) throw Error('The keyboard resize must be undoable');
      }
      const target = await wait('the restored Markdown image before dragging', getImage);
      const image = target.querySelector('img');
      const bounds = image.getBoundingClientRect();
      const pointer = (type, x, y) =>
        new PointerEvent(type, {
          view: window,
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          pointerId: 7,
          isPrimary: true,
          pointerType: 'mouse',
          clientX: x,
          clientY: y,
        });
      target
        .querySelector('.image-resize-corner')
        .dispatchEvent(pointer('pointerdown', bounds.right, bounds.bottom));
      window.dispatchEvent(pointer('pointermove', bounds.right + 56, bounds.bottom + 10));
      try {
        await wait(
          'live drag feedback at a larger width',
          () => image.clientWidth > bounds.width + 30,
        );
      } finally {
        window.dispatchEvent(pointer('pointerup', bounds.right + 56, bounds.bottom + 10));
      }
      const dragged = /\[Diagram\|([\d.]+)remx8rem\]\(sample\.svg\)/.exec(editor.getValue());
      if (!dragged || Number(dragged[1]) <= 10)
        throw Error('Dragging lost the alias or relative dimensions: ' + editor.getValue());
      editor.undo();
      const reset = await wait('the relative image before resetting', getImage);
      const resetSource = markdown.replace('|10remx8rem', '');
      if (major > 1 || minor >= 13) {
        reset.querySelector('img').click();
        editor.cm.contentDOM.dispatchEvent(
          new KeyboardEvent('keydown', { key: '0', bubbles: true, cancelable: true }),
        );
        if (editor.getValue() !== resetSource)
          throw Error('The 0 key did not reset the relative size');
        editor.undo();
      }
      const menuImage = await wait('the relative image before opening the menu', getImage);
      menuImage
        .querySelector('img')
        .dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }),
        );
      const menuItem = await wait('the image Reset size action', () =>
        [...document.querySelectorAll('.menu-item')].find(
          (item) => item.textContent.trim() === 'Reset size',
        ),
      );
      if (
        menuItem.classList.contains('is-disabled') ||
        [...document.querySelectorAll('.menu-item')].filter(
          (item) => item.textContent.trim() === 'Reset size',
        ).length !== 1
      )
        throw Error('The native image menu must have one enabled Reset size action');
      menuItem.click();
      if (editor.getValue() !== resetSource)
        throw Error('Reset size did not preserve the alias and target: ' + editor.getValue());
    } finally {
      // The second image click opens Obsidian's full-screen viewer over every later test.
      document.querySelector('.lightbox .modal-close-button')?.click();
      await wait('the image viewer to close', () => !document.querySelector('.lightbox'));
      await open('syntax.md', 'live', imageView.leaf);
      await app.vault.delete(scratch);
    }
  }
  return { ...navigation, ...content };
}
function checkSyntax(result) {
  assert.equal(result.uniqueHeading, true);
  assert.equal(result.duplicateHeading, true);
  assert.equal(result.attribute, 'Direct');
  assert.equal(result.emphasis, 'emphasized');
  assert.ok(result.links, JSON.stringify(result));
  assert.deepEqual(result.scripts, ['2', '2']);
  assert.equal(result.image, '50%');
  assert.match(result.figure, /Reference figure/);
  assert.match(result.caption, /Result summary/);
  assert.ok(
    result.contents.some((label) => label.includes('Details')),
    JSON.stringify(result),
  );
  assert.deepEqual(result.raw, []);
}

async function liveReferences(client) {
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

async function attributes() {
  const { open, editor: content, wait } = nativeTest;
  const view = await open('syntax.md', 'live');
  const editor = view.editor;
  const source = editor.getValue();
  const definition = editor.offsetToPos(source.indexOf('.sample'));
  try {
    editor.setCursor({ line: 0, ch: 0 });
    await wait('the emphasis to take its attributes', () =>
      content(view).querySelector('.sample.important'),
    );
    editor.setCursor(definition);
    await wait('the attribute source to reveal', () =>
      content(view).textContent.includes('{.sample'),
    );
    editor.replaceRange('.updated', definition, {
      ...definition,
      ch: definition.ch + '.sample'.length,
    });
    editor.setCursor({ line: 0, ch: 0 });
    await wait('the edited attributes to update the emphasis', () =>
      content(view).querySelector('.updated.important'),
    );
    editor.undo();
    await wait('attribute undo', () => editor.getValue() === source);
    return editor.getValue() === source;
  } finally {
    if (editor.getValue() !== source) editor.setValue(source);
    await view.save();
  }
}
function checkAttributes(result) {
  assert.equal(result, true);
}

async function properties() {
  const { open, wait, reading } = nativeTest;
  const view = await open('properties.md', 'live');
  const editor = view.editor;
  const source = editor.getValue();
  const changed = source.replace("'Alice'", "'Alicia'");
  const input = (root) =>
    root.querySelector('.extended-markdown-property-tree [contenteditable][aria-label="name"]');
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
      view.containerEl.querySelector('.extended-markdown-property-tree:has([aria-label="since"])'),
    );
    if (
      !tree.querySelector('input[type="checkbox"][aria-label="active"]')?.checked ||
      tree.querySelectorAll('[data-property-type="multitext"] .multi-select-pill').length !== 2
    )
      throw Error('Expected Obsidian checkbox and list controls inside the nested property');
    if (
      !tree.querySelector('[contenteditable][aria-label="date-as-text"]') ||
      !tree.querySelector('[aria-label="Expand or collapse repeated"]') ||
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
    const owner = tree.closest('.extended-markdown-property-owner');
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
    const add = await wait('the nested author Add button', () =>
      view.containerEl.querySelector(
        '[data-property-key="author"] .extended-markdown-property-tree > .extended-markdown-property-add',
      ),
    );
    const nativeAdd = view.containerEl.querySelector(
      '.metadata-add-button:not(.extended-markdown-property-add)',
    );
    if (add.tagName !== nativeAdd?.tagName)
      throw Error('Expected the native Add property element style');
    add.click();
    const name = await wait('an inline property name', () =>
      view.containerEl.querySelector('.extended-markdown-property-draft'),
    );
    name.value = 'ali';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    const suggestion = await wait('the suggested property name', () =>
      [...document.querySelectorAll('.extended-markdown-property-suggestion')].find(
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
        '[data-property-key="draft"] .extended-markdown-property-add',
      );
      return controls.length === 2 && [...controls];
    });
    if (editor.getValue() !== source || document.querySelector('.modal-container'))
      throw Error('Selecting Nested on an empty value should open the controls directly');
    initialControls[0].click();
    const firstName = await wait('the first key in a new nested object', () =>
      view.containerEl.querySelector(
        '[data-property-key="draft"] .extended-markdown-property-draft',
      ),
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
      return window.__EXTENDED_MARKDOWN_TEST_API__.parseYaml(yaml)?.draft?.status === null;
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
function checkProperties(result) {
  assert.deepEqual(result, { live: true, reading: true });
}

async function citations() {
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
function checkCitations(result) {
  assert.deepEqual(result, {
    names: ['First Book', 'Another Book'],
    definitions: [1, 2, 3, 4],
    navigation: true,
    unresolved: true,
    literal: true,
    raw: false,
  });
}

async function completeCitation(client) {
  await client.run(async () => {
    const citations = app.vault.getAbstractFileByPath('citations.md');
    const code = '\n\n```text\n@sm\n```\n';
    const file = await app.vault.create(
      'citation-completion.md',
      (await app.vault.read(citations)) + code,
    );
    const view = await nativeTest.open(file.path, 'live');
    const editor = view.editor;
    const plugin = app.plugins.plugins[window.__EXTENDED_MARKDOWN_TEST_ID__];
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
    const [major, minor, patch] = window.__EXTENDED_MARKDOWN_TEST_API__.apiVersion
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
