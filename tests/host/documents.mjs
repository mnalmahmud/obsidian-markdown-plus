import assert from 'node:assert/strict';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const documents = new URL('../vault/', import.meta.url);

function firstChange(expected, actual) {
  const [before, after] = [expected, actual].map((text) => text.toString().split('\n'));
  const at = after.findIndex((line, index) => line !== before[index]);
  return JSON.stringify([before[at], after[at]]);
}

export function copyTestDocuments(vault, { fonts, suppliedNote }) {
  const paths = readdirSync(documents).filter((name) => fonts || name !== 'font-acceptance.md');
  for (const name of paths) copyFileSync(new URL(name, documents), join(vault, name));
  writeFileSync(
    join(vault, 'sample.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#456789"/></svg>',
  );
  if (suppliedNote) {
    paths.push('note-under-test.md');
    writeFileSync(join(vault, 'note-under-test.md'), suppliedNote);
  }
  const originals = paths.map((name) => [name, readFileSync(join(vault, name))]);
  return () => {
    for (const [name, expected] of originals) {
      const actual = readFileSync(join(vault, name));
      assert.ok(
        actual.equals(expected),
        `Unexpected source changes: ${name}: ${firstChange(expected, actual)}`,
      );
    }
  };
}
