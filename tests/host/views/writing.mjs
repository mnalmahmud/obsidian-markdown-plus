/** Creates a note for one check, runs the check in each view, and removes the note. */
const inBothViews = (client, source, settings, probe) =>
  client.run(
    `async (source, settings) => {
      const { open, page, wait } = nativeTest,
        plugin = app.plugins.plugins['markdown-plus'],
        before = { ...plugin.settings };
      Object.assign(plugin.settings, settings);
      await plugin.applySettings();
      const file = await app.vault.create('writing-check.md', source);
      try {
        for (const mode of ['reading', 'live']) {
          const view = await open(file.path, mode);
          if (mode === 'live') view.editor.setCursor(0, 0);
          await (${probe})({ view, mode, wait, root: page(view) });
        }
      } finally {
        plugin.settings = before;
        await plugin.applySettings();
        await app.vault.delete(file);
      }
    }`,
    source,
    settings,
  );

export const callouts = (client) =>
  inBothViews(
    client,
    'Start\n\n> [!recipe] Pancakes\n> Eggs\n\n- [!recipe] Item\n- [!tip] Native\n- [ ] [!bug] Task\n',
    { callouts: 'recipe: orange, chef-hat' },
    async ({ root, wait, mode }) => {
      const color = (type) =>
        [...root.querySelectorAll(`.callout[data-callout=${type}]`)].map(
          (node) => getComputedStyle(node).backgroundColor,
        );
      await wait(`two orange callouts in the ${mode} view`, () => {
        const [block, item] = color('recipe');
        return block && block === item && item !== color('tip')[0] && color('bug').length;
      });
      await wait(
        `the chef hats in the ${mode} view`,
        () =>
          root.querySelectorAll('.callout-icon .lucide-chef-hat, svg.lucide-chef-hat').length === 2,
      );
    },
  );

export const tableCells = (client) =>
  inBothViews(
    client,
    'Start\n\n| Item {width=70%} | Price {.blue} |\n| - | - |\n| A | $1.50 |\n| B {.red} | $2 |\n| Total | =sum |\n\n^tbl-x\n\nPay ![[#^tbl-x:Total.Price]].\n',
    {},
    async ({ view, root, wait, mode }) => {
      const cells = () => [...root.querySelectorAll('table :is(th, td)')],
        text = () => cells().map((cell) => cell.textContent.trim());
      const shows = (total) =>
        wait(
          `the total ${total} in the ${mode} view`,
          () =>
            text().at(-1) === total &&
            root.querySelector('.markdown-plus-value')?.textContent.includes(total),
        );
      await shows('$3.50');
      const [, price, a, , b] = cells(),
        color = (cell) => getComputedStyle(cell).backgroundColor;
      if (text()[0] !== 'Item' || text()[4] !== 'B') throw Error('Attributes show: ' + text());
      if (new Set([price, a, b].map(color)).size !== 3)
        throw Error(`No cell colors in the ${mode} view`);
      await wait(`the column width in the ${mode} view`, () => {
        const [cell] = cells();
        return Math.abs(cell.offsetWidth / cell.parentElement.offsetWidth - 0.7) < 0.02;
      });
      if (mode === 'live') {
        // Obsidian itself draws only the edited cell again.
        const { editor } = view,
          at = editor.getValue().indexOf('$1.50');
        editor.replaceRange('$1.51 {.green}', editor.offsetToPos(at), editor.offsetToPos(at + 5));
        await shows('$3.51');
        await wait('the new color', () => cells()[3].classList.contains('green'));
      }
    },
  );

export const codeForms = (client) =>
  inBothViews(
    client,
    'Start `const a = 1`{.js}\n\n```js {.fold filename="a.js"}\none\ntwo\n```\n\n```js {emphasize-words="item, get.it"}\nitem = get.it(items)\n```\n',
    {},
    async ({ view, root, wait, mode }) => {
      await wait(`the colors of inline code in the ${mode} view`, () =>
        [...root.querySelectorAll('.token.keyword')].some((node) => node.textContent === 'const'),
      );
      await wait(`the marked words in the ${mode} view`, () => {
        const words = [...root.querySelectorAll('.markdown-plus-emphasized-word')];
        return words.map((node) => node.dataset.line ?? node.textContent).join('') === 'itemget.it';
      });
      const button = await wait(`the closed code in the ${mode} view`, () =>
        root.querySelector('.markdown-plus-code-fold'),
      );
      if (!button.textContent.includes('2 lines')) throw Error(button.textContent);
      if (mode === 'reading') {
        const code = button.nextElementSibling;
        if (code.offsetHeight) throw Error('The code is not closed');
        button.click();
        if (!code.offsetHeight || code.textContent !== 'one\ntwo\n')
          throw Error('The code did not open');
      } else {
        button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        await wait('the open code', () => !root.querySelector('.markdown-plus-code-fold'));
        if (view.editor.getCursor().line !== 3) throw Error('The cursor is not in the code');
      }
    },
  );

export const textForms = (client) =>
  inBothViews(
    client,
    'Start\n\n[blue]{.blue} [secret]{.spoiler} :tada: a -> b, c->d {漢字|かん|じ} $\\Own$\n',
    { smartPunctuation: true, macros: '\\newcommand{\\Own}{\\mathbb{R}}' },
    async ({ root, wait, mode }) => {
      await wait(`the text forms in the ${mode} view`, () => {
        const { textContent } = root;
        return (
          textContent.includes('🎉 a → b, c->d') &&
          root.querySelector('ruby')?.innerHTML === '漢<rt>かん</rt>字<rt>じ</rt>'
        );
      });
      const style = (name) => getComputedStyle(root.querySelector(name));
      if (style('.blue').color === getComputedStyle(root).color)
        throw Error('The text has no color');
      if (!style('.spoiler').filter.startsWith('blur')) throw Error('The spoiler shows its text');
      const math = await wait('the equation', () => root.querySelector('mjx-container'));
      if (math.querySelector('mjx-merror, [mathcolor=red]')) throw Error('The macro is unknown');
      // An unknown command would show its name, which has four characters.
      if (math.querySelectorAll('mjx-c').length !== 1) throw Error(math.innerHTML);
    },
  );

/** Right-clicks with a real mouse, because Obsidian decides from it which menu to show. */
export const menuItems = async (client) => {
  const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));
  const mouse = async (button, at) => {
    for (const type of ['mousePressed', 'mouseReleased'])
      await client.send('Input.dispatchMouseEvent', { type, button, clickCount: 1, ...at });
  };
  const table = '| a | b |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |\n';
  const cases = [
    {
      source: table,
      place: '4',
      item: 'Merge with cell above',
      result: /\| 2 4 +\|\n\| 3 +\| \^ +\|/,
    },
    {
      source: table,
      place: '4',
      edit: true,
      item: 'Merge with cell on the left',
      result: /\| 3 4 +\| < +\|/,
    },
    {
      source: table.replace('| 4', '| <'),
      place: '3',
      item: 'Split merged cell',
      result: /\| 3 +\| +\|/,
    },
    {
      source: table,
      place: '4',
      item: 'Add caption',
      result: /\| 4 +\|\n\nTable: Caption\n\n\^tbl-1/,
      selected: 'Caption',
    },
    {
      source: '```js\ncode\n```\n',
      place: 'code',
      item: 'Add caption',
      result: /```\n\nListing: Caption\n\n\^lst-1/,
      selected: 'Caption',
    },
    {
      source: '$$\nx\n$$\n',
      place: '.math-block',
      item: 'Add block name',
      result: /\$\$\n\n\^eq-1/,
      selected: '1',
    },
    {
      source: '![[menu.svg]]\n',
      place: '.internal-embed img',
      item: 'Add caption',
      result: /!\[\[menu\.svg\|Caption\]\] \^fig-1/,
      selected: 'Caption',
    },
  ];
  await client.run(async () => {
    await app.vault.create(
      'menu.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80"/></svg>',
    );
  });
  // On a slow computer, the menu opens before the cursor moves to the click.
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  for (const [index, { source, place, edit, item, result, selected }] of cases.entries()) {
    const at = await client.run(
      async (source, place, name) => {
        const { open, wait } = nativeTest;
        await app.vault.create(name, `Start\n\n${source}\nEnd\n`);
        const { contentEl, editor } = await open(name, 'live');
        editor.setCursor(0, 0);
        const node = await wait(place, () =>
          /^\./.test(place)
            ? contentEl.querySelector(place)
            : [...contentEl.querySelectorAll('.cm-table-widget td, .cm-line')].find(
                (node) => node.textContent.trim() === place,
              ),
        );
        // The image has no size before it loads.
        await wait('its place', () => node.getBoundingClientRect().height > 10);
        await new Promise((resolve) => setTimeout(resolve, 300));
        const { x, y, width, height } = node.getBoundingClientRect();
        return { x: x + Math.min(12, width / 2), y: y + height / 2 };
      },
      source,
      place,
      `menu-${index}.md`,
    );
    if (edit) {
      await mouse('left', at);
      await pause(300);
    }
    await mouse('right', at);
    await client.run(
      async (item, pattern, selected) => {
        const { wait } = nativeTest,
          { editor } = app.workspace.activeLeaf.view;
        const titles = () => [...document.querySelectorAll('.menu .menu-item-title')];
        const title = await wait(`“${item}” in the menu`, () =>
          titles().find((node) => node.textContent === item),
        ).catch((error) => {
          throw Error(`${error.message}: ${titles().map((node) => node.textContent)}`);
        });
        title.closest('.menu-item').click();
        await wait(`the result of “${item}”: ${JSON.stringify(editor.getValue())}`, () =>
          new RegExp(pattern).test(editor.getValue()),
        );
        // Obsidian writes the cell that was being edited when it closes.
        if (!selected) editor.setCursor(0, 0);
        else if (editor.getSelection() !== selected) throw Error(editor.getSelection());
        await new Promise((resolve) => setTimeout(resolve, 300));
        if (!new RegExp(pattern).test(editor.getValue())) throw Error(editor.getValue());
      },
      item,
      result.source,
      selected,
    );
  }
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
};
