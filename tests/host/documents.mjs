import assert from 'node:assert/strict';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const documents = new URL('../vault/', import.meta.url);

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
    for (const [name, expected] of originals)
      assert.ok(
        readFileSync(join(vault, name)).equals(expected),
        `Unexpected source changes: ${name}`,
      );
  };
}
