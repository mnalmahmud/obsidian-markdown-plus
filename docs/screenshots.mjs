import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSession } from '../tests/host/session.mjs';
import { installPageHelpers } from '../tests/host/page.mjs';
import { obsidian } from '../tests/obsidian.mjs';

/**
 * Show every example of the documentation in Obsidian, and save the picture for the site.
 * Usage: node docs/screenshots.mjs [--only=name,name]
 * An example is the code block right above a <Result name="…" /> tag.
 */
const pages = join(import.meta.dirname, 'src/content/docs');
const files = join(import.meta.dirname, 'examples');
const output = join(import.meta.dirname, 'src/assets/examples');
const only = process.argv
  .find((arg) => arg.startsWith('--only='))
  ?.slice(7)
  .split(',');

const examples = readdirSync(pages, { recursive: true })
  .filter((name) => name.endsWith('.mdx'))
  .flatMap((page) => {
    const source = readFileSync(join(pages, page), 'utf8');
    const found = [
      ...source.matchAll(
        /^(`{3,})md(?: wrap)?\n((?:(?!\1).*\n)*)\1\n(?:\n## .*\n)?\n<Result name="([^"]+)"([^>]*)\/>/gm,
      ),
    ].map(([, , note, name, options]) => ({
      name,
      note,
      wide: / wide /.test(options),
      properties: options.includes('mode="properties"'),
    }));
    if (found.length !== source.split('<Result ').length - 1)
      throw Error(`${page}: every <Result> needs a code block right above it`);
    return found;
  });
const chosen = examples.filter(({ name }) => !only || only.includes(name));

const { executable } = await obsidian('latest');
const session = createSession([executable, '--no-sandbox'], 'build/screenshots');
try {
  await session.start();
  const { client } = session;
  await client.run(installPageHelpers);
  await client.run(
    async (files) => {
      for (const [name, text] of files) await app.vault.adapter.write(name, text);
      const style = document.createElement('style');
      // The page around the note is not part of the example.
      style.textContent = `
        body { --file-line-width: 640px; }
        .inline-title, .mod-header .metadata-container:not(.shown), .collapse-indicator, .copy-code-button,
        .embedded-backlinks { display: none !important; }
        .markdown-preview-sizer { padding-bottom: 0 !important; min-height: 0 !important; }
        * { scrollbar-width: none !important; }
        *, ::before, ::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; caret-color: transparent !important; }`;
      document.head.append(style);
      const plugin = app.plugins.plugins['markdown-plus'];
      plugin.settings.callouts = 'recipe: orange, chef-hat';
      await plugin.applySettings();
      app.workspace.leftSplit.collapse();
      app.workspace.rightSplit.collapse();
    },
    readdirSync(files).map((name) => [name, readFileSync(join(files, name), 'utf8')]),
  );
  mkdirSync(output, { recursive: true });
  for (const { name, note, wide, properties } of chosen) {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1500,
      height: 2000,
      deviceScaleFactor: 2,
      mobile: false,
    });
    for (const [theme, id] of [
      ['light', 'moonstone'],
      ['dark', 'obsidian'],
    ]) {
      const clip = await client.run(
        async (name, note, id, wide, properties) => {
          app.changeTheme(id);
          const path = `Example ${name}.md`;
          if (!app.vault.getFileByPath(path)) await app.vault.create(path, note);
          const { activeLeaf: leaf } = app.workspace;
          await leaf.setViewState({
            type: 'markdown',
            state: { file: path, mode: properties ? 'source' : 'preview', source: false },
          });
          const root = leaf.view.contentEl.querySelector(
            properties ? '.markdown-source-view' : '.markdown-reading-view',
          );
          if (properties)
            for (const toggle of root.querySelectorAll('.markdown-plus-property-toggle'))
              if (toggle.getAttribute('aria-expanded') === 'false') toggle.click();
          let before;
          await nativeTest.wait('the note to stop changing', async () => {
            await new Promise((resolve) => setTimeout(resolve, 350));
            const now = root.innerHTML;
            return now === before || void (before = now);
          });
          for (const toggle of properties
            ? root.querySelectorAll('.markdown-plus-property-toggle[aria-expanded="false"]')
            : [])
            toggle.click();
          const shown = [
            ...root.querySelectorAll(
              properties
                ? '.metadata-container'
                : '.markdown-preview-sizer > div:not(.markdown-preview-pusher)',
            ),
          ].filter((node) => node.getBoundingClientRect().height > 0);
          const rects = shown.map((node) => node.getBoundingClientRect());
          const margin = [...root.querySelectorAll('.markdown-plus-margin-note')].map((node) =>
            node.getBoundingClientRect(),
          );
          const left = Math.min(...rects.map((rect) => rect.left)),
            top = Math.min(...rects.map((rect) => rect.top)),
            right = Math.max(...[...rects, ...(wide ? margin : [])].map((rect) => rect.right)),
            bottom = Math.max(...[...rects, ...margin].map((rect) => rect.bottom));
          return { x: left - 4, y: top - 4, width: right - left + 8, height: bottom - top + 8 };
        },
        name,
        note,
        id,
        wide,
        properties,
      );
      const { data } = await client.send('Page.captureScreenshot', {
        format: 'webp',
        quality: 90,
        clip: { ...clip, scale: 1 },
      });
      writeFileSync(join(output, `${name}-${theme}.webp`), Buffer.from(data, 'base64'));
    }
    console.log(name);
  }
} finally {
  await session.close();
}
