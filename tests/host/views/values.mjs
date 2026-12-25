import assert from 'node:assert/strict';

export async function propertyValues(client) {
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
      const root = nativeTest.page(view);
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

export async function propertyRenames(client) {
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

export async function tableValues(client) {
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
      const root = nativeTest.page(view);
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

export async function nestedValues(client) {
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
