import { test } from 'node:test';
import { columns } from '../src/features/tables/geometry';
import assert from 'node:assert/strict';
import { parse, stringify } from 'yaml';
import { editProperty, type PropertyChange } from '../src/features/properties/source';
import { nativeHtml, nativeSource } from './native-source';

/** The same numbers in every run, so that a failure can be repeated. */
function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (limit: number) => Math.floor(next() * limit);
  return { below, pick: <T>(items: readonly T[]) => items[below(items.length)] };
}

const pieces = [
  ...[
    'text ',
    'more\n',
    '\n',
    '\n\n',
    '  ',
    '    ',
    '> ',
    '- ',
    '1. ',
    'a) ',
    '(1) ',
    'i. ',
    '(@) ',
  ],
  ...[
    '# Heading\n',
    '[^1]',
    '[^1]: note\n',
    '^[inline]',
    '[[Note#^fig-a]]',
    '![[Note^b]]',
    '^fig-a\n',
  ],
  ...[
    '![a](b.png)',
    '{.c #id k=v}',
    '{',
    '}',
    '[',
    ']',
    '[@key, p. 3]',
    '@key',
    '-@key',
    '*',
    '**',
    '==',
  ],
  ...[
    '`',
    '```\n',
    '$',
    '$$\n',
    '%%',
    '<b>',
    '</b>',
    '::: {.box}\n',
    ':::\n',
    'Term\n: ',
    '~ ',
    ': Caption\n',
  ],
  ...[
    '| a | b |\n',
    '|---|---|\n',
    '+---+---+\n',
    '-----  -----\n',
    '---\n',
    '> [!note] x\n',
    'é',
    '🙂',
    '\t',
  ],
];

test('random notes parse without an error, and give the same result again later', () => {
  const { below, pick } = random(1);
  const notes = Array.from({ length: 300 }, () =>
    Array.from({ length: 3 + below(30) }, () => pick(pieces)).join(''),
  );
  const read = (note: string) => {
    try {
      const { bytes: _, ...result } = nativeSource(note);
      return JSON.stringify([result, nativeHtml(note)]);
    } catch (error) {
      throw Error(`Failed on ${JSON.stringify(note)}`, { cause: error });
    }
  };
  const first = notes.map(read);
  // The tokenizers are shared between notes, so one note must not change the next.
  notes.forEach((note, index) => assert.equal(read(note), first[index], JSON.stringify(note)));
});

test('random property edits change one value and keep the rest of the note', () => {
  const { below, pick } = random(2);
  const words = [
    'a',
    'b c',
    'true',
    '12',
    '- x',
    '# h',
    'a: b',
    "it's",
    '"q"',
    '[[Note]]',
    '',
    '~',
    '🙂',
    'a\nb',
    '|',
  ];
  const scalar = () => pick<unknown>([...words, below(100), true, null]);
  const styles = [{}, { indentSeq: false }, { indent: 4 }, { lineWidth: 20 }];
  for (let run = 0; run < 400; run++) {
    const properties: Record<string, unknown> = {
      title: scalar(),
      list: Array.from({ length: 1 + below(3) }, scalar),
      map: { first: scalar(), 'second key': [scalar()] },
      last: scalar(),
    };
    const source = `---\n${stringify(properties, pick(styles))}---\nBody\n---\n`;
    const wanted = structuredClone(properties);
    const key = pick(['title', 'list', 'map', 'last']);
    const change = pick<PropertyChange>([
      { type: 'set', value: scalar() },
      { type: 'set', value: pick<unknown>([[], [scalar()], { inner: scalar(), other: 1 }]) },
      { type: 'remove' },
    ]);
    if (change.type === 'set') wanted[key] = change.value;
    else delete wanted[key];
    const edit = editProperty(source, [key], change);
    const result = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
    const detail = JSON.stringify({ source, key, change, result });
    assert.ok(result.endsWith('\n---\nBody\n---\n'), detail);
    assert.deepEqual(parse(result.slice(4, -'---\nBody\n---\n'.length)), wanted, detail);
  }
});

test('the parsing time grows with the length of a note, not with its square', () => {
  const blocks = {
    figures: (at: number) => `![Caption ${at}](a.png)\n^fig-a${at}\n\n`,
    'fancy lists': (at: number) => `a) one ${at}\nb) two\n\ntext\n\n`,
    'grid tables': (at: number) => `+---+---+\n| a | ${at} |\n+---+---+\n\n`,
    containers: (at: number) => `::: {.box}\nText ${at}\n:::\n\n`,
  };
  for (const [name, block] of Object.entries(blocks)) {
    const time = (length: number) => {
      const times = [0, 1, 2].map((round) => {
        const note = Array.from({ length }, (_, at) => block(at + round * length)).join('');
        const start = performance.now();
        nativeSource(note);
        return performance.now() - start;
      });
      return Math.min(...times);
    };
    time(20);
    const short = time(60),
      long = time(480);
    // 8 times the text takes about 8 times as long. Its square would take 64 times as long.
    assert.ok(long < short * 24, `${name}: ${short.toFixed(1)} ms, then ${long.toFixed(1)} ms`);
    if (process.env.SHOW_TIMES) console.log(name, short, long);
  }
});

test('grid tables measure characters as a terminal does', () => {
  const widths = {
    a: 1,
    中: 2,
    'e\u0301': 1,
    '\u200b': 0,
    ｱﾞ: 2,
    कि: 2,
    '✅': 2,
    '👩🏽‍💻': 2,
    '1️⃣': 2,
  };
  for (const [character, width] of Object.entries(widths))
    assert.equal(columns(character), width, character);
});
