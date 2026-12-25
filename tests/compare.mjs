import { build } from 'esbuild';
import { execFile, execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { findAsar } from './obsidian.mjs';
import { customRbnfRules } from '../scripts/rbnf.mjs';

/**
 * Render the same notes with an earlier commit and with the working tree, and list what changed.
 * Usage: node tests/compare.mjs [commit] [--ignore=<regular expression>]
 * Notes that match --ignore are skipped, for syntax that was changed on purpose.
 */
process.env.OBSIDIAN_ASAR = findAsar();
const args = process.argv.slice(2);
const ref = args.find((arg) => !arg.startsWith('--')) ?? 'HEAD';
const ignored = args.find((arg) => arg.startsWith('--ignore='))?.slice('--ignore='.length);

/** Notes from the test vault, every documented example, and shuffled combinations of them. */
function corpus() {
  const vault = readdirSync('tests/vault')
    .filter((name) => name.endsWith('.md'))
    .map((name) => readFileSync(join('tests/vault', name), 'utf8'));
  const directory = 'docs/src/content/docs';
  const examples = readdirSync(directory, { recursive: true })
    .filter((name) => /\.mdx?$/.test(name))
    .flatMap((name) =>
      [
        ...readFileSync(join(directory, name), 'utf8').matchAll(
          /^(`{3,})(?:md|markdown)[^\n]*\n([\s\S]*?)^\1$/gm,
        ),
      ].map((match) => match[2]),
    );
  const extra = readFileSync('tests/compare-notes.md', 'utf8').split(/^=====$/m);
  const notes = [...vault, ...examples, ...extra].map((note) => note.replace(/^\n+/, ''));
  const blocks = notes
    .map((note) => note.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, ''))
    .filter((note) => note.trim());
  let seed = 11;
  const random = (limit) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * limit);
  };
  const mixed = Array.from({ length: 400 }, () =>
    Array.from({ length: 2 + random(3) }, () => {
      const block = blocks[random(blocks.length)];
      const wrap = random(6);
      if (wrap === 0) return block.replace(/^/gm, '> ');
      if (wrap === 1) return '::: {.box lang=bn}\n\n' + block + '\n\n:::';
      if (wrap === 2) return '- Item\n\n' + block.replace(/^(?=.)/gm, '  ');
      return block;
    }).join('\n\n'),
  );
  const all = [...notes, ...mixed];
  return ignored ? all.filter((note) => !new RegExp(ignored, 'm').test(note)) : all;
}

/** A list that is missing and a list that is empty mean the same thing. */
const same = (a, b) =>
  isDeepStrictEqual(a, b) || [a, b].every((v) => v === undefined || v?.length === 0);

/** Replace content hashes by their order, so that a renamed internal field is not a difference. */
function numbered(result) {
  const known = new Map();
  return JSON.parse(
    JSON.stringify(result).replace(/\b[0-9a-z]{4,7}-[0-9a-z]{4,7}-[0-9a-z]{1,4}\b/g, (key) => {
      if (!known.has(key)) known.set(key, 'key' + known.size);
      return known.get(key);
    }),
  );
}

/** Both commits split the notes the same way, so generated numbers still match. */
const parts = 4;
async function dump(root, inputs, name) {
  const out = join(root, 'build/tests');
  mkdirSync(out, { recursive: true });
  await build({
    // Commits before the features moved have the pipeline in the second place.
    entryPoints: ['src/app/pipeline.ts', 'src/document/pipeline.ts']
      .map((path) => join(root, path))
      .filter(existsSync)
      .slice(0, 1),
    bundle: true,
    platform: 'neutral',
    format: 'iife',
    globalName: 'MarkdownPlusNative',
    outfile: join(out, 'native-engine.js'),
  });
  await build({
    entryPoints: [join(root, 'tests/compare-dump.ts')],
    plugins: [customRbnfRules],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    alias: { obsidian: resolve('tests/obsidian-stub.ts') },
    external: ['jsdom', '@codemirror/state', '@codemirror/view'],
    outfile: join(out, 'compare-dump.cjs'),
  });
  const results = await Promise.all(
    inputs.map(async (input) => {
      const output = `${input}.${name}`;
      await promisify(execFile)(process.execPath, [join(out, 'compare-dump.cjs'), input, output], {
        cwd: root,
      });
      return JSON.parse(readFileSync(output, 'utf8'));
    }),
  );
  return results.flat().map(numbered);
}

const before = mkdtempSync(join(tmpdir(), 'markdown-plus-compare-'));
try {
  const archive = execFileSync(
    'git',
    ['archive', ref, 'src', 'tests', 'scripts', 'package.json', 'tsconfig.json'],
    {
      maxBuffer: 1 << 28,
    },
  );
  execFileSync('tar', ['-x', '-C', before], { input: archive });
  symlinkSync(resolve('node_modules'), join(before, 'node_modules'));
  cpSync('src/generated', join(before, 'src/generated'), { recursive: true });
  const notes = corpus();
  const size = Math.ceil(notes.length / parts);
  const inputs = Array.from({ length: parts }, (_, index) => {
    const input = join(before, `notes-${index}.json`);
    writeFileSync(input, JSON.stringify(notes.slice(index * size, (index + 1) * size)));
    return input;
  });
  const [old, current] = await Promise.all([
    dump(before, inputs, 'old'),
    dump(resolve('.'), inputs, 'new'),
  ]);
  let changed = 0;
  notes.forEach((note, index) => {
    const a = old[index],
      b = current[index];
    const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((key) =>
      key === 'model'
        ? [...new Set([...Object.keys(a.model ?? {}), ...Object.keys(b.model ?? {})])]
            .filter((name) => !same(a.model?.[name], b.model?.[name]))
            .map((name) => ['model.' + name, a.model?.[name], b.model?.[name]])
        : isDeepStrictEqual(a[key], b[key])
          ? []
          : [[key, a[key], b[key]]],
    );
    if (!fields.length) return;
    if (++changed > 5) return;
    console.log('\n--- Note ' + index + ' ---\n' + note.slice(0, 600));
    for (const [name, was, is] of fields.slice(0, 3)) {
      const [x, y] = [was, is].map((v) => (typeof v === 'string' ? v : (JSON.stringify(v) ?? '')));
      let at = 0;
      while (at < x.length && x[at] === y[at]) at++;
      const show = (text) => text.slice(Math.max(0, at - 60), at + 160);
      console.log(`${name}\n  before: ${show(x)}\n  now:    ${show(y)}`);
    }
  });
  const errors = current.filter((result) => result.error).length;
  console.log(`${notes.length} notes compared with ${ref}: ${changed} changed, ${errors} failed.`);
  process.exitCode = changed ? 1 : 0;
} finally {
  rmSync(before, { recursive: true, force: true });
}
