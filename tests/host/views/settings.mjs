/** The settings page shows every setting, and a change reaches the plugin. */
export const settings = (client) => client.run(changeSettings);

async function changeSettings() {
  const { wait } = nativeTest,
    plugin = app.plugins.plugins['markdown-plus'];
  app.setting.open();
  app.setting.openTabById('markdown-plus');
  try {
    const page = app.setting.contentEl,
      row = (name) =>
        [...page.querySelectorAll('.setting-item')].find(
          (item) => item.querySelector('.setting-item-name')?.textContent === name,
        );
    const change = async (name, value, stored) => {
      const input = (await wait(name, () => row(name))).querySelector('input, textarea');
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(name + ' to be stored', async () => {
        const { citations } = (await plugin.loadData()) ?? {};
        return JSON.stringify(citations) === JSON.stringify(stored);
      });
    };
    await change('Bibliography files', 'one.bib\n\n two.bib ', {
      bibliography: ['one.bib', 'two.bib'],
      style: 'apa',
    });
    await change('Citation style', 'ieee', { bibliography: ['one.bib', 'two.bib'], style: 'ieee' });
    await change('Citation style', '', { bibliography: ['one.bib', 'two.bib'], style: 'apa' });
    await change('Bibliography files', '', { bibliography: [], style: 'apa' });
    await change('Callout types', 'recipe: orange', { bibliography: [], style: 'apa' });
    await wait('the callout type', () => plugin.settings.callouts === 'recipe: orange');
    await change('Math macros', '\\newcommand{\\R}{x}', { bibliography: [], style: 'apa' });
    await wait('the macro', () => plugin.settings.macros === '\\newcommand{\\R}{x}');
    await change('Math macros', '', { bibliography: [], style: 'apa' });
    await change('Callout types', '', { bibliography: [], style: 'apa' });
    const toggle = row('Smart punctuation').querySelector('.checkbox-container'),
      before = plugin.settings.smartPunctuation;
    for (const expected of [!before, before]) {
      toggle.click();
      await wait('the toggle', () => plugin.settings.smartPunctuation === expected);
    }
  } finally {
    app.setting.close();
  }
}
