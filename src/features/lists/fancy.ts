import type { NativeFunction } from '../../core/hooks';
import { LineReader } from '../../core/fragments';
import type { NativeNode } from '../../core/syntax';
import type { ListConvention } from '../../core/types';
import { listCounterStyle } from '../../document/lists';

type Eat = { (source: string): Add; now(): NonNullable<NativeNode['position']>['start'] };
type Add = {
  (...args: unknown[]): NativeNode;
  reset: ((...args: unknown[]) => NativeNode) & { test?: (...args: unknown[]) => unknown };
  test: (...args: unknown[]) => unknown;
};
const pattern = /^( *)(\(?)(#|\d+|[A-Za-z]+)([.)])(?=\s|$)/;
const roman = /^m*(?:cm)?d?(?:cd)?c*(?:xc)?l?(?:xl)?x*(?:ix)?v?(?:iv)?i*$/;
function romanValue(value: string): number | undefined {
  const text = value.toLowerCase();
  if (!text || !roman.test(text)) return;
  const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const n = values[text[i]],
      next = values[text[i + 1]] ?? 0;
    total += n < next ? -n : n;
  }
  return Number.isSafeInteger(total) ? total : undefined;
}
function marker(line: string, expected?: ListConvention) {
  const match = pattern.exec(line);
  if (!match || (match[2] && match[4] !== ')')) return;
  const token = match[3],
    prefix = match[2],
    suffix = match[4] + ' ';
  let style: ListConvention['style'], start: number | undefined;
  if (token === '#') {
    style = expected?.style ?? 'decimal';
    start = 1;
  } else if (/^\d+$/.test(token)) {
    style = 'decimal';
    start = Number(token);
  } else if (expected?.style.endsWith('alpha')) {
    if (token.length !== 1) return;
    style = token === token.toUpperCase() ? 'upper-alpha' : 'lower-alpha';
    start = token.toLowerCase().charCodeAt(0) - 96;
  } else if (expected?.style.endsWith('roman') || token.length > 1 || /^[iI]$/.test(token)) {
    // "Mix." and "Di." are words.
    if (token !== token.toUpperCase() && token !== token.toLowerCase()) return;
    // So are "DC." and "MD.": no list starts at 40 or later.
    if (!expected && token.length > 1 && /[^ivx]/i.test(token)) return;
    style = token === token.toUpperCase() ? 'upper-roman' : 'lower-roman';
    start = romanValue(token);
  } else {
    style = token === token.toUpperCase() ? 'upper-alpha' : 'lower-alpha';
    start = token.toLowerCase().charCodeAt(0) - 96;
  }
  if (start === undefined || !Number.isSafeInteger(start)) return;
  if (
    expected &&
    (style !== expected.style || prefix !== expected.prefix || suffix !== expected.suffix)
  )
    return;
  if (/^[A-Z]$/.test(token) && match[4] === '.' && !/^[ \t]{2}/.test(line.slice(match[0].length)))
    return;
  if (
    !expected &&
    !prefix &&
    match[4] === '.' &&
    token === 'p' &&
    /^\s+\d/.test(line.slice(match[0].length))
  )
    return;
  return {
    indentation: match[1].length,
    width: match[0].length - match[1].length,
    start,
    convention: { style, prefix, suffix },
  };
}

/** Preserve the native list tokenizer and its exact source positions, nesting and block contents. */
function fancyStart(first: NonNullable<ReturnType<typeof marker>>, source: string) {
  return (
    first.convention.style !== 'decimal' ||
    !!first.convention.prefix ||
    source.trimStart()[0] === '#'
  );
}

export function withFancyLists(original: NativeFunction) {
  const tokenizer = function (
    this: { inList?: boolean },
    eat: Eat,
    source: string,
    silent?: boolean,
  ) {
    const first = marker(source.split('\n', 1)[0]);
    if (!first || (this.inList && first.start !== 1) || !fancyStart(first, source))
      return Reflect.apply(original, this, [eat, source, silent]) as unknown;
    if (silent) return first.start === 1;
    const lines: string[] = [],
      reader = new LineReader(source);
    for (let line = reader.at(0); line !== undefined; line = reader.at(lines.length)) {
      if (!pattern.test(line)) {
        const after = lines.at(-1)?.trim() === '';
        lines.push(line);
        // This ends the list. Obsidian does not read further, so the rest needs no new markers.
        if (after && /^[^\s*+-]/.test(line)) break;
        continue;
      }
      const value = marker(line, first.convention),
        item = value?.indentation === first.indentation;
      if (lines.length && !item) {
        const next = marker(line);
        if (next && next.indentation <= first.indentation) break;
      }
      lines.push(
        item
          ? ' '.repeat(value.indentation) +
              '1' +
              '0'.repeat(value.width - 2) +
              '.' +
              line.slice(value.indentation + value.width)
          : line,
      );
    }
    const normalized = lines.join('\n');
    // Native eat.reset/test rewind their input. Track that input cursor directly;
    // document offsets include quote/list prefixes and cannot index this fragment.
    let cursor = 0;
    const translated = Object.assign((text: string) => {
      const before = cursor,
        add = eat(source.slice(cursor, cursor + text.length));
      cursor += text.length;
      const call = Object.assign((...args: unknown[]) => add(...args), add);
      call.reset = (...args: unknown[]) => {
        const node = add.reset(...args);
        cursor = before;
        return node;
      };
      call.test = (...args: unknown[]) => {
        const position = add.test(...args);
        cursor = before;
        return position;
      };
      call.reset.test = call.test;
      return call;
    }, eat);
    const node = Reflect.apply(original, this, [translated, normalized, silent]) as
      NativeNode | boolean | undefined;
    if (!node || typeof node === 'boolean') return node;
    node.start = first.start;
    node.numbering = first.convention;
    node.data = {
      ...node.data,
      hProperties: {
        ...node.data?.hProperties,
        style: `list-style-type:${listCounterStyle(first.convention)}`,
      },
    };
    return node;
  };
  return Object.assign(tokenizer, original, {
    interruptsListParagraph(line: string) {
      const first = marker(line);
      return !!first && first.start === 1 && fancyStart(first, line);
    },
  });
}
