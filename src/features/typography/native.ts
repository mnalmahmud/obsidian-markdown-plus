import type { NativeNode } from '../../core/syntax';
import { advancePoint as advance, type SourcePoint as Point } from '../../core/positions';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): Point };
interface Parser {
  tokenizeInline(source: string, point: Point): NativeNode[];
}

/** Pandoc's escaped space binds adjacent prose without changing saved text. */
export function nonbreakingSpace(eat: Eat, source: string, silent?: boolean) {
  if (!source.startsWith('\\ ')) return;
  if (silent) return true;
  return eat('\\ ')({
    type: 'text',
    value: '\u00a0',
    presentation: { feature: 'typography', text: '\u00a0', attributes: {}, hidden: [] },
  });
}
nonbreakingSpace.locator = (source: string, from: number) => source.indexOf('\\ ', from);

export function scripts(this: Parser, eat: Eat, source: string, silent?: boolean) {
  const delimiter = source[0];
  if (
    !['^', '~'].includes(delimiter) ||
    source[1] === delimiter ||
    (delimiter === '^' && source[1] === '[')
  )
    return;
  let end = 0;
  for (let i = 1; i < source.length; i++) {
    if (source[i] === '\\') {
      i++;
      continue;
    }
    if (source[i] === delimiter) {
      end = i;
      break;
    }
    if (/\s/.test(source[i])) break;
  }
  if (!end) return;
  const content = source.slice(1, end);
  if (silent) return true;
  const start = eat.now(),
    tag = delimiter === '^' ? 'sup' : 'sub';
  const children = this.tokenizeInline(content, advance(start, source[0]));
  const spaces = (node: NativeNode) => {
    if (['code', 'inlineCode', 'math', 'inlineMath', 'html', 'comment'].includes(node.type)) return;
    if (node.type === 'text' && node.value?.includes('\\')) {
      const text = node.value.replace(/\\[ \t]/g, '\u00a0');
      if (text !== node.value) {
        node.value = text;
        node.presentation = { feature: 'typography', text, attributes: {}, hidden: [] };
      }
    }
    node.children?.forEach(spaces);
  };
  children.forEach(spaces);
  return eat(source.slice(0, end + 1))({
    type: 'paragraph',
    data: { hName: tag },
    presentation: {
      feature: 'typography',
      tag,
      attributes: {},
      hidden: [
        { start, end: advance(start, source[0]) },
        {
          start: advance(start, source.slice(0, end)),
          end: advance(start, source.slice(0, end + 1)),
        },
      ],
    },
    children,
  });
}
scripts.locator = (source: string, from: number) => {
  const a = source.indexOf('^', from),
    b = source.indexOf('~', from);
  return a < 0 ? b : b < 0 ? a : Math.min(a, b);
};
export function abbreviation(eat: Eat, source: string, silent?: boolean) {
  const match = /^ {0,3}\*\[[^\]\n]+\]:[^\n]*(?:\n[ \t]+[^\n]+)*/.exec(source);
  if (!match) return;
  if (silent) return true;
  const start = eat.now(),
    end = advance(start, match[0]);
  return eat(match[0])({
    type: 'comment',
    value: '',
    presentation: { feature: 'abbreviations', attributes: {}, hidden: [{ start, end }] },
  });
}
interface Quotes {
  single: boolean;
  double: boolean;
  previous: string;
}
const quotes = (): Quotes => ({ single: false, double: false, previous: '' });
function smartText(source: string, state: Quotes): string {
  const text = source.replace(/\.{3}/g, '…').replace(/---/g, '—').replace(/--/g, '–');
  let result = '';
  const characters = [...text];
  for (let i = 0; i < characters.length; i++) {
    const character = characters[i];
    if (character === '"') {
      result += state.double ? '”' : '“';
      state.double = !state.double;
    } else if (character === "'") {
      if (/[\p{L}\p{N}]/u.test(state.previous) && /[\p{L}\p{N}]/u.test(characters[i + 1] ?? ''))
        result += '’';
      else {
        result += state.single ? '’' : '‘';
        state.single = !state.single;
      }
    } else result += character;
    state.previous = character;
  }
  return result;
}
export function applySmartPunctuation(root: NativeNode): void {
  function visit(node: NativeNode, state: Quotes): void {
    if (['code', 'inlineCode', 'html', 'comment', 'math', 'inlineMath', 'yaml'].includes(node.type))
      return;
    if (
      node.type === 'text' &&
      node.value &&
      node.position &&
      node.position.start.line === node.position.end.line &&
      node.position.end.offset - node.position.start.offset === node.value.length
    ) {
      const text = smartText(node.value, state);
      if (text !== node.value) {
        node.value = text;
        node.presentation = { feature: 'smartPunctuation', text, attributes: {}, hidden: [] };
      }
    }
    const blocks =
      node.content === 'blocks' ||
      node.div ||
      ['root', 'list', 'listItem', 'blockquote', 'table', 'tableRow', 'tableCell'].includes(
        node.type,
      );
    node.children?.forEach((child) => visit(child, blocks ? quotes() : state));
  }
  visit(root, quotes());
}
