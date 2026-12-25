import assert from 'node:assert/strict';
import test from 'node:test';
import { NumberingRegistry } from '../src/core/registry';
import { captionEdits } from '../src/features/menu/captions';
import { cellAt, mergeEdits, pipeTable } from '../src/features/menu/cells';
import type { TextEdit } from '../src/view/insert';
import { analyze } from './native-source';

const apply = (source: string, edits: readonly TextEdit[]) =>
  [...edits]
    .sort((a, b) => b.from - a.from)
    .reduce(
      (text, { from, to, text: added }) => text.slice(0, from) + added + text.slice(to),
      source,
    );

/** `§` is the place of the click. */
function click(marked: string) {
  const offset = marked.indexOf('§');
  return { source: marked.replace('§', ''), offset };
}
function merge(marked: string, action: 'above' | 'left' | 'split') {
  const { source, offset } = click(marked),
    table = pipeTable(source, offset)!,
    { row, column } = cellAt(table, offset)!,
    edits = mergeEdits(source, table, row, column)[action];
  return edits && apply(source, edits);
}

test('cells join with the cell above or on the left, keep their text, and split again', () => {
  const head = 'Text\n\n| a | b |\n|---|---|\n';
  const cases: [string, 'above' | 'left' | 'split', string | undefined][] = [
    ['| 1 | 2 |\n| 3§ | 4 |', 'above', '| 1 3 | 2 |\n| ^ | 4 |'],
    ['| 1 | 2 |\n| 3 | 4§ |', 'left', '| 1 | 2 |\n| 3 4 | < |'],
    ['| 1 | 2 |\n|§ | 4 |', 'above', '| 1 | 2 |\n| ^| 4 |'],
    ['| 1 {.red} | 2 |\n| 3§ {.blue} | 4 |', 'above', '| 1 3 {.red} | 2 |\n| ^ | 4 |'],
    ['| 1 | [[x\\|y]] |\n| 3 | 4§ |', 'above', '| 1 | [[x\\|y]] 4 |\n| 3 | ^ |'],
    // Not into the header.
    ['| 1§ | 2 |', 'above', undefined],
    // The first cell is wider than the second one.
    ['| 1 | < |\n| 3§ | 4 |', 'above', undefined],
    ['| 1 | < |\n| 3§ | < |', 'above', '| 1 3 | < |\n| ^ | ^ |'],
    ['| 1 | < |\n| ^§ | ^ |', 'split', '| 1 |  |\n|  |  |'],
    ['| 1 | 2§ |', 'split', undefined],
    // Code with a line in it: the cells are not certain.
    ['| 1 | `a|b` |\n| 3 | 4§ |', 'left', undefined],
  ];
  for (const [body, action, expected] of cases)
    assert.equal(merge(head + body, action), expected && head + expected, body);
  assert.equal(
    merge('> | a | b§ |\n> |---|---|\n> | 1 | 2 |', 'left'),
    '> | a b | < |\n> |---|---|\n> | 1 | 2 |',
  );
});

test('a caption and a name are added where the parser finds them', () => {
  const table = '| a |\n|---|\n| 1§ |',
    plain = table.replace('§', '');
  const cases: [string, string | undefined, string | undefined][] = [
    [table, `${plain}\n\nTable: Caption\n\n^tbl-1`, `${plain}\n\n^tbl-1`],
    [`${table}\n\nTable: Mine`, undefined, `${plain}\n\nTable: Mine\n\n^tbl-1`],
    [`${table}\n^tbl-x\n\nEnd`, `${plain}\n\nTable: Caption\n\n^tbl-x\n\nEnd`, undefined],
    [`${table}\n\nTable: Mine\n\n^tbl-x`, undefined, undefined],
    [
      '```js\na§\n```\nEnd ^lst-1',
      '```js\na\n```\n\nListing: Caption\n\n^lst-2\n\nEnd ^lst-1',
      '```js\na\n```\n\n^lst-2\n\nEnd ^lst-1',
    ],
    [
      '> ```js\n> a§\n> ```',
      '> ```js\n> a\n> ```\n>\n> Listing: Caption\n>\n> ^lst-1',
      '> ```js\n> a\n> ```\n>\n> ^lst-1',
    ],
    ['$$\nx§\n$$', undefined, '$$\nx\n$$\n\n^eq-1'],
    ['![[a.png§]]', '![[a.png|Caption]] ^fig-1', '![[a.png]] ^fig-1'],
    ['![[a.png|300§]]', '![[a.png|Caption|300]] ^fig-1', '![[a.png|300]] ^fig-1'],
    ['![[a.png|Mine§]] ^fig-x', undefined, undefined],
    ['![§](a.png)', '![Caption](a.png) ^fig-1', '![](a.png) ^fig-1'],
    ['Text ![[a.png§]]', undefined, undefined],
    ['![[Note§]]', undefined, undefined],
    ['Te§xt', undefined, undefined],
  ];
  for (const [marked, caption, name] of cases) {
    const { source, offset } = click(marked),
      model = analyze(source, new NumberingRegistry()),
      found = captionEdits(model, offset);
    assert.equal(
      found.caption && apply(source, found.caption.edits),
      caption,
      `caption: ${marked}`,
    );
    assert.equal(found.name && apply(source, found.name.edits), name, `name: ${marked}`);
    for (const change of [found.caption, found.name]) {
      if (!change) continue;
      const result = apply(source, change.edits),
        typed = result.slice(change.select.from, change.select.to);
      assert.match(typed, /^(?:Caption|\d+)$/);
      if (change === found.caption && !/\^tbl-x/.test(result)) {
        const targets = [...(analyze(result, new NumberingRegistry()).targets?.keys() ?? [])];
        assert.ok(targets.length, `numbered: ${result}`);
      }
    }
  }
});
