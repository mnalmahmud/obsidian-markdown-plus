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
