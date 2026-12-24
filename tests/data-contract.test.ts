import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NumberingRegistry } from '../src/core/registry';
import { editProperty, propertyDocument } from '../src/features/properties/source';
import { imageDimensions } from '../src/features/images/sizing';
import cldr from '../src/generated/numbering.json';
import icu from './rbnf-golden.json';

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

test('relative image dimensions apply only to supported positive units', () => {
  assert.deepEqual(imageDimensions('Description|60%x12em'), { width: '60%', height: '12em' });
  for (const label of ['300x200', 'Description', '0%', '25px;display:none'])
    assert.equal(imageDimensions(label), undefined, label);
});
