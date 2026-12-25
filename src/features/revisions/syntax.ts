import type { NativeNode } from '../../core/syntax';
import { advancePoint, type SourcePoint } from '../../core/positions';
import type { SyntaxFeature } from '../../document/feature';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): SourcePoint };
interface Parser {
  tokenizeInline(source: string, point: SourcePoint): NativeNode[];
  tokenizeBlock(source: string, point: SourcePoint): NativeNode[];
}
const marks = {
  '++': ['++}', 'ins'],
  '--': ['--}', 'del'],
  '~~': ['~~}', 'span'],
  '>>': ['<<}', 'span'],
  '==': ['==}', 'mark'],
} as const;
export function scanRevision(source: string) {
  if (source[0] !== '{') return;
  const kind = source.slice(1, 3) as keyof typeof marks,
    spec = marks[kind];
  if (!spec) return;
  let depth = 1,
    split = -1;
  for (let at = 3; at < source.length; at++) {
    if (source[at] === '\\') {
      at++;
      continue;
    }
    if (source[at] === '`' || source[at] === '$') {
      const character = source[at];
      let width = 1;
      while (source[at + width] === character) width++;
      const close = source.indexOf(character.repeat(width), at + width);
      if (close >= 0) {
        at = close + width - 1;
        continue;
      }
    }
    if (source.startsWith('{' + kind, at)) {
      depth++;
      at += 2;
      continue;
    }
    if (source.startsWith(spec[0], at)) {
      if (--depth === 0)
        return kind === '~~' && split < 0
          ? undefined
          : { kind, tag: spec[1], close: at, end: at + 3, split };
      at += 2;
    } else if (kind === '~~' && depth === 1 && split < 0 && source.startsWith('~>', at)) {
      split = at;
      at++;
    }
  }
}
function token(parser: Parser, eat: Eat, source: string, block: boolean, silent?: boolean) {
  const mark = scanRevision(source);
  if (!mark) return;
  const raw = source.slice(0, mark.end);
  if (block && (!raw.includes('\n\n') || (source[mark.end] && source[mark.end] !== '\n'))) return;
  if (!block && raw.includes('\n\n')) return;
  if (silent) return true;
  const start = eat.now(),
    point = (at: number) => advancePoint(start, source.slice(0, at));
  const children = (from: number, to: number) =>
    block
      ? parser.tokenizeBlock(source.slice(from, to), point(from))
      : parser.tokenizeInline(source.slice(from, to), point(from));
  const hidden = [
    { start, end: point(3) },
    { start: point(mark.close), end: point(mark.end) },
  ];
  let content: NativeNode[];
  if (mark.kind === '~~') {
    hidden.push({ start: point(mark.split), end: point(mark.split + 2) });
    content = [
      {
        type: 'paragraph',
        data: { hName: 'del' },
        children: children(3, mark.split),
        position: { start: point(3), end: point(mark.split) },
        presentation: { feature: 'revisions', tag: 'del', attributes: {}, hidden: [] },
      },
      {
        type: 'paragraph',
        data: { hName: 'ins' },
        children: children(mark.split + 2, mark.close),
        position: { start: point(mark.split + 2), end: point(mark.close) },
        presentation: { feature: 'revisions', tag: 'ins', attributes: {}, hidden: [] },
      },
    ];
  } else content = children(3, mark.close);
  return eat(raw)({
    type: 'paragraph',
    review: block || undefined,
    content: block ? 'blocks' : undefined,
    data: {
      hName: block ? 'div' : mark.tag,
      hProperties: {
        className:
          'extended-markdown-revision' +
          (mark.kind === '>>' ? ' extended-markdown-review-comment' : ''),
        ...(mark.kind === '>>' ? { role: 'note' } : {}),
      },
    },
    children:
      block && mark.tag !== 'span'
        ? [
            {
              type: 'paragraph',
              data: { hName: mark.tag },
              children: content,
              position: { start: point(3), end: point(mark.close) },
            },
          ]
        : content,
    presentation: {
      feature: 'revisions',
      ...(block ? {} : { tag: mark.tag }),
      attributes: {
        ...(mark.kind === '>>' ? { role: 'note' } : {}),
        className:
          mark.kind === '>>' ? 'extended-markdown-review-comment' : 'extended-markdown-revision',
      },
      hidden,
    },
  });
}
function revisionInline(this: Parser, eat: Eat, source: string, silent?: boolean) {
  return token(this, eat, source, false, silent);
}
revisionInline.locator = (source: string, from: number) => source.indexOf('{', from);
function revisionBlock(this: Parser, eat: Eat, source: string, silent?: boolean) {
  return token(this, eat, source, true, silent);
}

export const revisions: SyntaxFeature = {
  name: 'revisions',
  blocks: { extendedRevisionBlock: { tokenize: revisionBlock } },
  inlines: { extendedRevision: revisionInline },
};
