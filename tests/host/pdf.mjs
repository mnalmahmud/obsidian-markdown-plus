import assert from 'node:assert/strict';
import { copyFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export async function exportPdf(session, name, options = {}) {
  const file = name + '.md';
  const path = join(session.root, 'exports', name + '.pdf');
  await session.client.run(print, { file, path, ...options });
  let data;
  try {
    data = readFileSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  assert.ok(
    data?.subarray(0, 5).toString() === '%PDF-',
    `Obsidian did not write ${name}.pdf. See launchLog and sharedMemory in the report.`,
  );
  const destination = join(session.output, name + '.pdf');
  copyFileSync(path, destination);
  return {
    path: destination,
    bytes: data.length,
    sha256: createHash('sha256').update(data).digest('hex'),
  };
}

async function print({ file, path, css, cold }) {
  await app.workspace.activeLeaf.setViewState({
    type: 'markdown',
    state: { file, mode: 'preview', source: false },
  });
  const { Modal } = window.__EXTENDED_MARKDOWN_TEST_API__;
  const original = Modal.prototype.open;
  let modal;
  // Obsidian exposes the export command, but its file chooser needs a real dialog.
  Modal.prototype.open = function (...args) {
    if (this.file?.path === file && typeof this.printToPdf === 'function') modal = this;
    return original.apply(this, args);
  };
  try {
    app.commands.executeCommandById('workspace:export-pdf');
  } finally {
    Modal.prototype.open = original;
  }
  if (!modal) throw Error('Native PDF export modal was not opened');
  modal.close();
  const style = css && document.head.createEl('style', { text: css });
  try {
    if (cold) app.plugins.plugins[window.__EXTENDED_MARKDOWN_TEST_ID__].citations.invalidate();
    await modal.printToPdf({
      includeName: false,
      pageSize: 'Letter',
      landscape: false,
      marginsType: 0,
      scaleFactor: 100,
      scale: 1,
      open: false,
      filepath: path,
    });
  } finally {
    style?.remove();
  }
}

const poppler = (bin, ...args) => execFileSync(bin, args, { encoding: 'utf8' });
const text = (path) => poppler('pdftotext', '-layout', path, '-');
const requireText = (value, present, absent = []) => {
  for (const phrase of present) assert.ok(value.includes(phrase), `PDF lost ${phrase}`);
  for (const phrase of absent) assert.ok(!value.includes(phrase), `PDF leaked ${phrase}`);
};
function footnoteDestinations(path, count, repeat) {
  const destinations = poppler('pdfinfo', '-dests', path);
  const definition = /"fn-(\d+)-[^"\n]+"$/gm;
  const reference = /"fnref-(\d+)(?:-(\d+))?-[\w]+"$/gm;
  const ordinals = Array.from({ length: count }, (_, index) => index + 1);
  assert.deepEqual(
    [...destinations.matchAll(definition)].map((m) => Number(m[1])).sort(),
    ordinals,
  );
  assert.deepEqual(
    [...destinations.matchAll(reference)].map((m) => `${m[1]}:${m[2] ?? 0}`).sort(),
    [...ordinals.map((n) => `${n}:0`), ...(repeat ? ['1:1'] : [])].sort(),
  );
}
const verifyNumbering = (path) => {
  const value = text(path);
  assert.match(value, /৫\.\s+First item/);
  assert.match(value, /৬\.\s+Second item/);
  assert.match(value, /৭\.\s+Third item/);
  assert.match(value, /XII\.\s+Roman first/);
  assert.match(value, /XIII\.\s+Roman second/);
  requireText(value, ['٢', '٣', 'Bengali definition.', 'Inline explanation.'], ['[^42]', ':::']);
  footnoteDestinations(path, 3, true);
};
const verifySyntax = (path) => {
  requireText(
    text(path),
    [
      'Styled paragraph.',
      'Reference figure',
      'Result summary',
      'emphasized',
      'Details',
      'native link',
    ],
    ['{.', '{{TOC}}', '[@fig:sample]', ':::'],
  );
  assert.match(poppler('pdfinfo', '-dests', path), /extended-markdown-reference-/);
  const xml = poppler('pdftohtml', '-xml', '-i', '-stdout', path);
  for (const [phrase, color] of [
    ['Styled paragraph\\.', '#ff0000'],
    ['This is', '#000000'],
  ]) {
    const font = new RegExp(`<text[^>]*font="(\\d+)"[^>]*>[^\\n]*${phrase}`).exec(xml)?.[1];
    assert.ok(font, `No printed text run for ${phrase}`);
    const actual = new RegExp(`<fontspec id="${font}"[^>]*color="([^"]+)"`).exec(xml)?.[1];
    assert.equal(actual, color, `Printed color of ${phrase}`);
  }
};
const verifyEmbeds = (path) => {
  const value = text(path);
  assert.equal((value.match(/৬\.\s+Section second/g) ?? []).length, 3);
  requireText(value, ['Definition outside the selected section.'], ['Earlier definition.', '![[']);
};
const verifyLayout = (path) => {
  const value = text(path);
  requireText(
    value,
    ['The limit is 40 requests per day.', 'It costs 25 in all, for 23 visits.'],
    ['^', '<', '![['],
  );
  // The note stands beside its text, and no note is repeated at the end.
  assert.match(value, /six weeks.*From May to June\./);
  for (const note of ['From May to June', 'About nine in ten', 'Beside a list'])
    assert.equal(value.split(note).length, 2, note);
};
const verifyCitations = (path) => {
  requireText(
    text(path),
    ['First Book', 'Another Book', '[@missing]', '[@literal]'],
    ['[@smith2024]', 'NO_PRINTED_FORM'],
  );
  footnoteDestinations(path, 4, false);
};
const verifyFont = (path) => {
  const value = text(path);
  for (const [marker, label] of [
    ['十二', 'Algorithmic first'],
    ['十三', 'Algorithmic second'],
    ['一二', 'Decimal first'],
    ['一三', 'Decimal second'],
  ])
    assert.match(value, new RegExp(`${marker}\\.\\s+${label}`));
};

export function pdfCases(session) {
  return [
    ['numbering', verifyNumbering],
    ['syntax', verifySyntax, { css: '.styled {color:#ff0000!important;}' }],
    ['embeds', verifyEmbeds],
    ['layout', verifyLayout],
    ['citations', verifyCitations, { cold: true }],
    ...(session.fonts ? [['font-acceptance', verifyFont]] : []),
    ...(session.suppliedNote ? [['note-under-test']] : []),
  ];
}

export async function verifyPagination(session, output) {
  const source = paginationSource();
  await session.client.run(async (markdown) => {
    await app.vault.create('pagination.md', markdown);
    const { open, reading, wait } = nativeTest;
    const root = reading(await open('pagination.md'));
    await wait(
      'the spanning table and lists',
      () =>
        root.querySelector('th[colspan="2"]') &&
        root.querySelectorAll('td[rowspan="2"]').length === 60 &&
        root.querySelectorAll('td ul').length === 60,
    );
  }, source);
  const artifact = await exportPdf(session, 'pagination');
  output.push(artifact);
  const value = text(artifact.path);
  const pages = Number(/^Pages:\s+(\d+)$/m.exec(poppler('pdfinfo', artifact.path))?.[1]);
  assert.ok(pages >= 3, 'The table must span at least three pages');
  const ids = [...value.matchAll(/\b[RAB]\d{3}\b/g)].map(([id]) => id).sort();
  const expected = Array.from({ length: 60 }, (_, i) =>
    ['R', 'A', 'B'].map((prefix) => prefix + String(i).padStart(3, '0')),
  )
    .flat()
    .sort();
  assert.deepEqual(ids, expected, 'Lost or duplicated table cells');
  requireText(value, ['Multipage spanning table']);
  return { pages, cells: ids.length };
}

function paginationSource() {
  const widths = [14, 14, 24];
  const border = (mark) => '+' + widths.map((width) => mark.repeat(width)).join('+') + '+';
  const row = (cells) => '|' + cells.map((cell, i) => cell.padEnd(widths[i])).join('|') + '|';
  const separator =
    '|' +
    ' '.repeat(widths[0]) +
    '+' +
    widths
      .slice(1)
      .map((width) => '-'.repeat(width))
      .join('+') +
    '+';
  const lines = [
    border('-'),
    '|' +
      'Grouped columns'.padEnd(widths[0] + widths[1] + 1) +
      '|' +
      'Details'.padEnd(widths[2]) +
      '|',
    border('='),
  ];
  for (let i = 0; i < 60; i++) {
    const id = String(i).padStart(3, '0');
    lines.push(
      row(['R' + id, 'A' + id, 'First paragraph.']),
      row(['', '', '']),
      row(['', '', '- Native list item']),
      separator,
      row(['', 'B' + id, 'Second paragraph.']),
      border('-'),
    );
  }
  return lines.join('\n') + '\n\nTable: Multipage spanning table\n';
}
