import assert from 'node:assert/strict';

export async function copyFootnotes(client) {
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

export async function marginNotes(client) {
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
      const root = nativeTest.page(view);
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
