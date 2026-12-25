import assert from 'node:assert/strict';

export async function syntax() {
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

export function checkSyntax(result) {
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

export async function attributes() {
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

export function checkAttributes(result) {
  assert.equal(result, true);
}

export async function layouts() {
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

export function checkLayouts({ reading, live }) {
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

export async function fancyListEditing(client) {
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

export async function mergedCells(client) {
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

export async function codeNotes(client) {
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

export async function commands() {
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

export function checkCommands(value) {
  const source = 'One[^5] two[^2].\n\n[^2]: Two.\n[^5]: Five.';
  assert.deepEqual(value, {
    text: { line: 3, ch: 6 },
    reference: { line: 0, ch: 3 },
    renumbered: 'One[^1] two[^2].\n\n[^2]: Two.\n[^1]: Five.',
    undone: source,
    contents: source.replace('.\n\n', '.\n\n{{TOC}}\n\n'),
  });
}
