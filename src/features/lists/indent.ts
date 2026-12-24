import { indentString } from '@codemirror/language';
import { countColumn, type ChangeSpec, type Transaction } from '@codemirror/state';
import type { ListItem } from '../../core/types';

function indentation(text: string, quotes: number) {
  let from = 0;
  for (let i = 0; i < quotes; i++) {
    const prefix = /^[ \t]*> ?/.exec(text.slice(from));
    if (!prefix) return;
    from += prefix[0].length;
  }
  const spaces = /^[ \t]*/.exec(text.slice(from))![0];
  return { from, spaces };
}

/** Match the native move's column delta inside this item's quote container. */
export function carryListBody(
  transaction: Transaction,
  item: ListItem,
  touched: ReadonlySet<number>,
  carried: Map<number, ChangeSpec>,
) {
  const { startState, newDoc } = transaction;
  const line = startState.doc.line(item.line + 1);
  const quotes = line.text.slice(0, item.marker.from - line.from).split('>').length - 1;
  const before = indentation(line.text, quotes);
  const after = indentation(newDoc.line(line.number).text, quotes);
  if (!before || !after || before.from !== after.from) return;
  const columns = (spaces: string) => countColumn(spaces, startState.tabSize);
  const delta = columns(after.spaces) - columns(before.spaces);
  if (!delta) return;

  const added =
    delta > 0 && after.spaces.endsWith(before.spaces)
      ? after.spaces.slice(0, after.spaces.length - before.spaces.length)
      : '';
  const removed =
    delta < 0 && before.spaces.endsWith(after.spaces)
      ? before.spaces.slice(0, before.spaces.length - after.spaces.length)
      : '';
  const last = startState.doc.lineAt(item.to - 1).number;
  for (let n = line.number + 1; n <= last; n++) {
    if (touched.has(n) || carried.has(n)) continue;
    const child = newDoc.line(n);
    const prefix = indentation(child.text, quotes);
    if (!prefix) continue;
    const { from, spaces } = prefix;
    const to = from + spaces.length;
    if (!child.text.slice(to).trim()) continue;
    const width = columns(spaces);
    const next = Math.max(0, width + delta);
    if (next === width) continue;
    const shifted = added
      ? added + spaces
      : removed && spaces.startsWith(removed)
        ? spaces.slice(removed.length)
        : undefined;
    carried.set(n, {
      from: child.from + from,
      to: child.from + to,
      insert: shifted ?? indentString(startState, next),
    });
  }
}
