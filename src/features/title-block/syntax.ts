import type { NativeNode } from '../../core/syntax';
import type { SyntaxFeature } from '../../document/feature';

const element = (tag: string, name: string, children: NativeNode[]): NativeNode => ({
  type: 'paragraph',
  data: { hName: tag, hProperties: { className: name } },
  children,
});

/** Lines of a paragraph, whether or not Obsidian shows single line breaks. */
function lines(node: NativeNode): NativeNode[][] {
  const result: NativeNode[][] = [[]];
  for (const child of node.children ?? []) {
    if (child.type === 'break') result.push([]);
    else if (child.type === 'text')
      (child.value ?? '').split('\n').forEach((value, index) => {
        if (index) result.push([]);
        result.at(-1)!.push({ ...child, value });
      });
    else result.at(-1)!.push(child);
  }
  return result;
}

/** Pandoc's `% Title`, `% Authors` and `% Date` lines at the very start of a note. */
function titleBlock(root: NativeNode): void {
  const first = root.children?.[0];
  if (first?.type !== 'paragraph' || first.data?.hName || first.position?.start.line !== 1) return;
  const fields: NativeNode[][] = [];
  const all = lines(first);
  let at = 0;
  for (; at < all.length; at++) {
    const start = all[at][0];
    const text = start?.type === 'text' ? start.value! : '';
    if (/^%(?:[ \t]|$)/.test(text) && fields.length < 3) {
      start.value = text.slice(1).trimStart();
      fields.push([...all[at]]);
    } else if (fields.length && /^[ \t]/.test(text)) {
      start.value = text.trimStart();
      fields.at(-1)!.push({ type: 'text', value: ' ' }, ...all[at]);
    } else break;
  }
  const filled = (field?: NativeNode[]) =>
    field?.some((node) => node.type !== 'text' || node.value?.trim());
  if (!fields.some(filled)) return;
  const [title, authors, date] = fields;
  const block = element('header', 'extended-markdown-title-block', []);
  block.position = first.position;
  if (filled(title)) block.children!.push(element('h1', 'title', title));
  if (filled(authors)) block.children!.push(element('p', 'author', authors));
  if (filled(date)) block.children!.push(element('p', 'date', date));
  const rest = all
    .slice(at)
    .flatMap((line, index) => (index ? [{ type: 'break' }, ...line] : line));
  root.children!.splice(0, 1, block, ...(rest.length ? [{ ...first, children: rest }] : []));
}

export const titleBlocks: SyntaxFeature = { name: 'title-block', group: titleBlock };
