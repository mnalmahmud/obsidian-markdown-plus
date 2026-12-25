import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NumberingRegistry } from '../src/core/registry';
import {
  editProperty,
  propertyDocument,
  type PropertyChange,
  type PropertyPath,
} from '../src/features/properties/source';
import { imageDimensions } from '../src/features/images/sizing';
import cldr from '../src/generated/numbering.json';
import icu from './rbnf-golden.json';

type PropertyEdit = [path: PropertyPath, change: PropertyChange];

test('positional systems map all ten CLDR digits, including supplementary characters and signs', () => {
  const format = new NumberingRegistry();
  for (const [id, system] of Object.entries(cldr)) {
    if (!('digits' in system)) continue;
    const digits = Array.from(system.digits);
    for (const value of [0, 9876543210, -102]) {
      const expected = String(value).replace(/[0-9]/g, (digit) => digits[Number(digit)]);
      const result = format.format(value, id);
      assert.equal(result.text.replace(/[\u061c\u200e\u200f]/g, ''), expected, id);
      assert.equal(result.system, id);
    }
  }
});

test('algorithmic output matches the independent ICU oracle for every registered algorithmic system', () => {
  const format = new NumberingRegistry();
  const registered = Object.entries(cldr)
    .filter(([, value]) => value.type === 'algorithmic')
    .map(([id]) => id);
  assert.deepEqual(new Set(Object.keys(icu.systems)), new Set(registered));
  for (const [id, cases] of Object.entries(icu.systems))
    for (const [value, expected] of Object.entries(cases))
      assert.equal(format.format(Number(value), id).text, expected, `${id} ${value}`);
});

test('localized numerals remain correct when Intl falls back to Latin', () => {
  const IntlNumberFormat = Intl.NumberFormat;
  Intl.NumberFormat = (() =>
    new IntlNumberFormat('en', {
      numberingSystem: 'latn',
      useGrouping: false,
    })) as typeof Intl.NumberFormat;
  try {
    assert.equal(new NumberingRegistry().format(42, 'arab').text, '٤٢');
  } finally {
    Intl.NumberFormat = IntlNumberFormat;
  }
});

test('nested YAML editing preserves exact neighboring bytes and refuses malformed values', () => {
  const source =
    "\uFEFF---\r\naccount:\r\n  name: 'Old' # chosen name\r\n  count: 9007199254740993\r\n  rate: 1.0000000000000001\r\n---\r\nBody.";
  const apply = (value: string, edit: { from: number; to: number; insert: string }) =>
    value.slice(0, edit.from) + edit.insert + value.slice(edit.to);
  assert.equal(
    apply(source, editProperty(source, ['account', 'name'], { type: 'set', value: 'New' })),
    source.replace("'Old'", "'New'"),
  );
  const nested = apply(
    source,
    editProperty(source, ['account'], { type: 'add', key: 'ready', value: true }),
  );
  assert.equal(propertyDocument(nested).document.getIn(['account', 'count']), 9007199254740993n);
  assert.equal(propertyDocument(nested).document.getIn(['account', 'ready']), true);
  assert.match(nested, /rate: 1\.0000000000000001\r\n/);
  assert.ok(nested.endsWith('---\r\nBody.'));
  assert.throws(() => editProperty('---\naccount: [\n---', ['account'], { type: 'set', value: 1 }));
});

const editYaml = (yaml: string, ...args: PropertyEdit) => {
  const source = `---\n${yaml}\n---\nBody.`;
  const edit = editProperty(source, ...args);
  const result = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
  return { result, value: propertyDocument(result).document.toJS() };
};

test('nested YAML editing refuses to drop a value that is reused elsewhere', () => {
  const refused: [string, ...PropertyEdit][] = [
    ['m:\n  a: &x 1\n  b: 2\nafter: *x', ['m', 'a'], { type: 'remove' }],
    ['m:\n  a: &x 1\n  b: *x', ['m', 'a'], { type: 'remove' }],
    ['m:\n  - &x 1\n  - 2\nafter: *x', ['m', 0], { type: 'remove' }],
    // A second anchor with the same name would silently change the value of "after".
    ['o: &x 0\nm:\n  a: &x 1\nafter: *x', ['m', 'a'], { type: 'remove' }],
    ['m:\n  a:\n    c: &x 1\nafter: *x', ['m', 'a'], { type: 'set', value: 3 }],
  ];
  for (const [yaml, ...args] of refused)
    assert.throws(() => editYaml(yaml, ...args), /reused elsewhere/, yaml);

  const unused = editYaml('m:\n  a: &x 1\n  b: 2', ['m', 'a'], { type: 'remove' });
  assert.deepEqual(unused.value, { m: { b: 2 } });
  const together = editYaml('m:\n  a:\n    c: &x 1\n    d: *x\n  b: 2', ['m', 'a'], {
    type: 'remove',
  });
  assert.deepEqual(together.value, { m: { b: 2 } });
});

test('the last item of a list can be removed, also from a list without indentation', () => {
  for (const yaml of ['m:\n- a', 'm:\n- a\nb: 1', 'm:\n  - a', 'm:\n  l:\n  - a']) {
    const path = yaml.includes('l:') ? ['m', 'l', 0] : ['m', 0],
      { value } = editYaml(yaml, path, { type: 'remove' });
    assert.deepEqual(value.m.l ?? value.m, [], yaml);
  }
});

test('nested YAML editing keeps comments out of text that needs quoting', () => {
  for (const value of ['--- draft', '---', '... more', 'one\ntwo'])
    for (const old of ['two', '2', '"two"']) {
      const block = editYaml(`m:\n  b: ${old} # note`, ['m', 'b'], { type: 'set', value });
      assert.deepEqual(block.value, { m: { b: value } });
      assert.match(block.result, / # note\n/);
      const flow = editYaml(`m: [${old}, 3] # note`, ['m', 0], { type: 'set', value });
      assert.deepEqual(flow.value, { m: [value, 3] });
    }
  const renamed = editYaml('m:\n  a: 1 # note', ['m', 'a'], { type: 'rename', key: '--- k' });
  assert.deepEqual(renamed.value, { m: { '--- k': 1 } });
});

test('relative image dimensions apply only to supported positive units', () => {
  assert.deepEqual(imageDimensions('Description|60%x12em'), { width: '60%', height: '12em' });
  for (const label of ['300x200', 'Description', '0%', '25px;display:none'])
    assert.equal(imageDimensions(label), undefined, label);
});
