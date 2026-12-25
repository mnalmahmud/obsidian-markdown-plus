import { literal, type NativeNode } from '../../core/syntax';
import { advancePoint as advance, type SourcePoint as Point } from '../../core/positions';
import type { SyntaxFeature } from '../../document/feature';
import { emoji } from '../../document/emoji';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): Point };
interface Parser {
  tokenizeInline(source: string, point: Point): NativeNode[];
}

/** Pandoc's escaped space binds adjacent prose without changing saved text. */
function nonbreakingSpace(eat: Eat, source: string, silent?: boolean) {
  if (!source.startsWith('\\ ')) return;
  if (silent) return true;
  return eat('\\ ')({
    type: 'text',
    value: '\u00a0',
    presentation: { feature: 'typography', text: '\u00a0', attributes: {}, hidden: [] },
  });
}
nonbreakingSpace.locator = (source: string, from: number) => source.indexOf('\\ ', from);

function scripts(this: Parser, eat: Eat, source: string, silent?: boolean) {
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
    if (literal.has(node.type)) return;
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
/** `:smile:`. A colon after a letter or digit starts no name, so `1:100:2` stays as it is. */
function emojiName(eat: Eat, source: string, silent?: boolean) {
  const [match, name] = /^:([a-z\d_+-]+):(?![\p{L}\p{N}])/u.exec(source) ?? [];
  if (!match || !Object.hasOwn(emoji, name)) return;
  if (silent) return true;
  return eat(match)({
    type: 'text',
    value: emoji[name],
    presentation: { feature: 'typography', text: emoji[name], attributes: {}, hidden: [] },
  });
}
emojiName.locator = (source: string, from: number) => {
  let at = source.indexOf(':', from);
  while (at > 0 && /[\p{L}\p{N}:]/u.test(source[at - 1])) at = source.indexOf(':', at + 1);
  return at;
};

const eastAsian =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}\p{Script=Hangul}]/u;
/** `{漢字|かんじ}` shows how to read a word, and `{漢字|かん|じ}` how to read each character. */
function ruby(eat: Eat, source: string, silent?: boolean) {
  // In a table, the lines have a backslash.
  const match = /^\{([^{}|\\\n]+)((?:\\?\|[^{}|\\\n]*)+)\}/.exec(source);
  if (!match || !eastAsian.test(match[1])) return;
  const base = [...match[1]],
    readings = match[2].replaceAll('\\', '').slice(1).split('|');
  const pairs: [string, string][] | undefined =
    readings.length === 1
      ? [[match[1], readings[0]]]
      : readings.length === base.length
        ? base.map((character, at) => [character, readings[at]])
        : undefined;
  if (!pairs || !readings.some(Boolean)) return;
  if (silent) return true;
  return eat(match[0])({
    type: 'paragraph',
    data: { hName: 'ruby' },
    presentation: {
      feature: 'typography',
      text: match[1],
      ruby: pairs,
      attributes: {},
      hidden: [],
    },
    children: pairs.flatMap(([character, reading]) => [
      { type: 'text', value: character },
      {
        type: 'paragraph',
        data: { hName: 'rt' },
        // Contents lists and links show the word alone.
        generatedLabel: true,
        children: [{ type: 'text', value: reading }],
      },
    ]),
  });
}
ruby.locator = (source: string, from: number) => source.indexOf('{', from);

interface Quotes {
  single: boolean;
  double: boolean;
  previous: string;
}
const quotes = (): Quotes => ({ single: false, double: false, previous: '' });
const arrows: Record<string, string> = {
  '<->': '↔',
  '<=>': '⇔',
  '->': '→',
  '<-': '←',
  '=>': '⇒',
  '-->': '⟶',
  '<--': '⟵',
};
function smartText(source: string, state: Quotes): string {
  const text = source
    // Only between spaces, so that code such as `a->b` stays as it is.
    .replace(
      /(^|\s)(<->|<=>|<--|-->|->|<-|=>)(?=\s|$)/g,
      (_, before: string, arrow: string) => before + arrows[arrow],
    )
    .replace(/\.{3}/g, '…')
    .replace(/---/g, '—')
    .replace(/--/g, '–');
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
function applySmartPunctuation(root: NativeNode): void {
  function visit(node: NativeNode, state: Quotes): void {
    if (literal.has(node.type)) return;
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

export const typography: SyntaxFeature = {
  name: 'typography',
  inlines: {
    extendedScripts: scripts,
    extendedNonbreakingSpace: nonbreakingSpace,
    extendedEmoji: emojiName,
    extendedRuby: ruby,
  },
  resolve: (root, { options }) => {
    if (options.smartPunctuation) applySmartPunctuation(root);
  },
};
