import assert from 'node:assert/strict';

export async function stoppedWorker(client) {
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
