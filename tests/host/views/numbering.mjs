import assert from 'node:assert/strict';

export async function readingNumbering() {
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

export function checkNumbering(result) {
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

export async function liveNumbering() {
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

export function checkLiveNumbering(result) {
  assert.deepEqual(result, {
    initial: ['৫.', '৬.', '৭.'],
    repeat: ['[১]', '[১-১]'],
    edited: ['৮.', '৯.', '১০.'],
    definition: '٢',
    literal: true,
    restored: true,
  });
}

export async function checkNativeFootnoteHover(client) {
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

export async function boundaries() {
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

export function checkBoundaries(result) {
  assert.deepEqual(result, {
    refs: ['١', '١-١'],
    definitions: 1,
    literal: true,
    code: true,
    list: 5,
  });
}

export async function continuedNumbering(client) {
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

export async function outlineNumbers(client) {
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
