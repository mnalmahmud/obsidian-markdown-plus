import assert from 'node:assert/strict';

export async function embeds() {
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

export function checkEmbeds({ reading, live }) {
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

export async function inlineEmbeds(client) {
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
      const root = nativeTest.page(view);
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

export async function blockRanges(client) {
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
    nativeTest.hoverLink(view, target, 'range-source#^a..^tbl-two', path);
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

export async function calloutRanges(client) {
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
        target = view.contentEl.createEl('a', { text: id });
      nativeTest.hoverLink(view, target, `callout-source#^${id}`, file.path);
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
