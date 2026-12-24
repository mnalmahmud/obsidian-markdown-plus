import type { Markup } from '../../core/types';
import { scanRevision } from './native';

/** Only native-parser-recognized marks are eligible, including nested marks. */
export function revisionEdits(
  source: string,
  markup: readonly Markup[],
  action: 'accept' | 'reject',
  from = 0,
  to = source.length,
) {
  type Revision = {
    from: number;
    to: number;
    mark: NonNullable<ReturnType<typeof scanRevision>>;
    children: Revision[];
  };
  const roots: Revision[] = [],
    stack: Revision[] = [];
  const marks = markup
    .filter((m) => m.feature === 'revisions')
    .sort((a, b) => a.from - b.from || b.to - a.to);
  for (const range of marks) {
    const mark = scanRevision(source.slice(range.from, range.to));
    if (!mark) continue;
    while (stack.length && stack.at(-1)!.to <= range.from) stack.pop();
    const node: Revision = { from: range.from, to: range.to, mark, children: [] };
    (stack.at(-1)?.children ?? roots).push(node);
    stack.push(node);
  }
  const selected: Revision[] = [];
  const choose = (nodes: Revision[]) => {
    for (const node of nodes) {
      if (from === to) {
        if (node.from <= from && node.to > to) {
          const before = selected.length;
          choose(node.children);
          if (selected.length === before) selected.push(node);
        }
      } else if (node.from >= from && node.to <= to) selected.push(node);
      else if (node.from <= to && node.to >= from) choose(node.children);
    }
  };
  choose(roots);
  const replacement = (node: Revision): string => {
    const { mark } = node;
    if (
      mark.kind === '>>' ||
      (mark.kind === '++' && action === 'reject') ||
      (mark.kind === '--' && action === 'accept')
    )
      return '';
    const start = node.from + (mark.kind === '~~' && action === 'accept' ? mark.split + 2 : 3);
    const end = node.from + (mark.kind === '~~' && action === 'reject' ? mark.split : mark.close);
    let text = '',
      at = start;
    for (const child of node.children)
      if (child.from >= start && child.to <= end) {
        text += source.slice(at, child.from) + replacement(child);
        at = child.to;
      }
    return text + source.slice(at, end);
  };
  return selected.map((node) => ({ from: node.from, to: node.to, insert: replacement(node) }));
}
