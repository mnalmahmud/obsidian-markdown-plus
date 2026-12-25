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
