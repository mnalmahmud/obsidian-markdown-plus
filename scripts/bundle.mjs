import { build } from 'esbuild';
import { customRbnfRules } from './rbnf.mjs';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const destination = resolve(process.env.MARKDOWN_PLUS_BUILD_DIR || '.');
mkdirSync(destination, { recursive: true });
const license = readFileSync(new URL('../LICENSE', import.meta.url), 'utf8');
const notices = readFileSync(new URL('./THIRD_PARTY_NOTICES', import.meta.url), 'utf8');
// Obsidian runs on iOS 15.6, and one unknown piece of syntax stops the whole plugin there.
const target = ['es2025', 'ios15.6'];
/** The citation parser can also download a file. The plugin never asks it to, so that code stays out. */
const offline = {
  name: 'offline',
  setup(build) {
    build.onLoad({ filter: /citation-js[\\/]core[\\/].*[\\/]fetchFile(Async)?\.js$/ }, () => ({
      contents: `
        const offline = () => { throw Error('Markdown Plus never goes online'); };
        export { offline as default, offline as fetchFile, offline as fetchFileAsync, offline as setUserAgent };`,
    }));
  },
};
const worker = await build({
  entryPoints: ['src/app/worker.ts'],
  bundle: true,
  write: false,
  metafile: true,
  format: 'iife',
  platform: 'browser',
  target,
  minify: true,
});
const main = await build({
  entryPoints: ['src/app/main.ts'],
  plugins: [customRbnfRules, offline],
  write: false,
  metafile: true,
  outfile: join(destination, 'main.js'),
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target,
  minify: true,
  external: ['obsidian', '@codemirror/state', '@codemirror/view', '@codemirror/language'],
  define: { NATIVE_WORKER_SOURCE: JSON.stringify(worker.outputFiles[0].text) },
  sourcemap: false,
  logLevel: 'info',
});
// Collect notices from packages that actually contribute to either distributed bundle.
// Dependencies remain package-manager owned; only their required notices enter main.js.
const licenses = new Map();
for (const input of [
  ...Object.keys(worker.metafile.inputs),
  ...Object.keys(main.metafile.inputs),
]) {
  const marker = input.lastIndexOf('node_modules/');
  if (marker < 0) continue;
  const rest = input.slice(marker + 'node_modules/'.length).split('/');
  const root =
    input.slice(0, marker) +
    'node_modules/' +
    rest.slice(0, rest[0].startsWith('@') ? 2 : 1).join('/');
  const info = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const id = `${info.name}@${info.version}`;
  if (licenses.has(id)) continue;
  const files = readdirSync(root).filter((name) => /^licen[cs]e(?:\..*)?$/i.test(name));
  if (!files.length) {
    if (info.license !== 'MIT') throw Error(`Missing distributed license for ${id}`);
    const terms = license.slice(license.indexOf('Permission is hereby granted')).trim();
    licenses.set(
      id,
      `License declared by package.json: MIT\nAuthor: ${typeof info.author === 'string' ? info.author : (info.author?.name ?? '')}\nSource: ${info.repository?.url ?? info.repository ?? ''}\n\n${terms}`,
    );
    continue;
  }
  licenses.set(id, files.map((name) => readFileSync(join(root, name), 'utf8')).join('\n'));
}
const banner = [license + notices, ...[...licenses].map(([id, text]) => `${id}\n${text}`)].join(
  '\n\n',
);
for (const { text } of main.outputFiles)
  if (/\bfetch\s*\(|\brequestUrl\b|\bWebSocket\b|\bsendBeacon\b/.test(text))
    throw Error('main.js has code that can go online');
for (const output of main.outputFiles)
  writeFileSync(output.path, `/*!\n${banner.replaceAll('*/', '* /')}\n*/\n${output.text}`);
if (destination !== resolve('.'))
  for (const file of ['manifest.json', 'styles.css']) copyFileSync(file, join(destination, file));
