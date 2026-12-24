import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { syntaxFeatures } from '../src/features';
import { viewFeatures } from '../src/features/views';

const layers = ['core', 'document', 'view', 'features', 'app'];
const lists = ['src/features/index.ts', 'src/features/views.ts'];

test('each layer imports only from the layers before it, and features do not import each other', () => {
  const wrong = [];
  for (const file of globSync('src/{core,document,view,features,app}/**/*.ts')) {
    const [, layer, feature] = file.split('/');
    for (const [, path] of readFileSync(file, 'utf8').matchAll(
      /(?:from|import|import\()\s*'(\.[^']+)'/g,
    )) {
      const [, target, other] = relative('.', join(dirname(file), path)).split('/');
      if (target === 'generated') continue;
      const allowed =
        layers.indexOf(target) >= 0 &&
        layers.indexOf(target) <= layers.indexOf(layer) &&
        !(
          layer === 'features' &&
          target === 'features' &&
          other !== feature &&
          !lists.includes(file)
        );
      if (!allowed) wrong.push(`${file} imports ${path}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('every feature folder is in a list, and no name is used twice', () => {
  const folders = new Set(globSync('src/features/*/*.ts').map((file) => file.split('/')[2]));
  assert.deepEqual(
    new Set([...syntaxFeatures, ...viewFeatures].map((feature) => feature.name)),
    folders,
  );
  for (const list of [syntaxFeatures, viewFeatures])
    assert.equal(new Set(list.map((feature) => feature.name)).size, list.length);
});
