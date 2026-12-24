import { build } from 'esbuild';
import { customRbnfRules } from '../scripts/rbnf.mjs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync } from 'node:fs';
const alias = { obsidian: resolve('tests/obsidian-stub.ts') };
const mode = process.argv[2];
if (mode && !['--spec', '--reference', '--profile'].includes(mode))
  throw Error('Unknown test suite: ' + mode);
const files = readdirSync('tests').filter((name) =>
  name.endsWith(mode === '--spec' ? '.spec.test.ts' : '.test.ts'),
);
// Without this check the parser tests fail to load and the remaining tests still report success.
const archives = [
  process.env.OBSIDIAN_ASAR,
  '/opt/Obsidian/resources/obsidian.asar',
  '/Applications/Obsidian.app/Contents/Resources/obsidian.asar',
];
if (!archives.some((path) => path && existsSync(path))) {
  console.error('These tests need Obsidian. Set OBSIDIAN_ASAR to its obsidian.asar file.');
  process.exit(1);
}
mkdirSync('build/tests', { recursive: true });
await build({
  entryPoints: ['src/document/pipeline.ts'],
  bundle: true,
  platform: 'neutral',
  format: 'iife',
  globalName: 'ExtendedMarkdownNative',
  outfile: 'build/tests/native-engine.js',
});
if (mode === '--reference') {
  const result = spawnSync(process.execPath, ['tests/conformance.mjs'], { stdio: 'inherit' });
  process.exit(result.status ?? 1);
}
if (mode !== '--spec')
  await build({
    entryPoints: ['src/rendering/native-worker.ts'],
    bundle: true,
    platform: 'neutral',
    format: 'iife',
    outfile: 'build/tests/native-worker.js',
  });
if (mode === '--profile') {
  await build({
    entryPoints: ['tests/research/profile.ts'],
    plugins: [customRbnfRules],
    outfile: 'build/tests/profile.mjs',
    bundle: true,
    platform: 'node',
    format: 'esm',
    banner: {
      js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
    },
  });
  const result = spawnSync(process.execPath, ['--expose-gc', 'build/tests/profile.mjs'], {
    stdio: 'inherit',
  });
  process.exit(result.status ?? 1);
}
const suite = mode === '--spec' ? 'build/tests/spec.cjs' : 'build/tests/suite.cjs';
await build({
  stdin: {
    contents: files
      .sort()
      .map((name) => 'import ' + JSON.stringify('./' + name))
      .join('\n'),
    sourcefile: 'suite.ts',
    resolveDir: resolve('tests'),
    loader: 'ts',
  },
  plugins: [customRbnfRules],
  outfile: suite,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  alias,
  external: ['jsdom', '@codemirror/state', '@codemirror/view'],
  define: { NATIVE_WORKER_SOURCE: '""' },
});
const result = spawnSync(process.execPath, ['--test', '--test-isolation=none', suite], {
  stdio: 'inherit',
});
process.exitCode = result.status ?? 1;
