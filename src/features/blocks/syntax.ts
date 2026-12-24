import { nativeLinePoint, type NativeBlockParser, nativeBlockLines } from '../../core/fragments';
import type { NativeNode } from '../../core/syntax';

import { advancePoint as advance, type SourcePoint as Point } from '../../core/positions';
import type { SyntaxFeature } from '../../document/feature';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): Point };
interface Parser extends NativeBlockParser {
  interruptParagraph: [string, ...unknown[]][];
  blockTokenizers: Record<string, Function>;
  tokenizeInline(source: string, point: Point): NativeNode[];
  tokenizeBlock(source: string, point: Point): NativeNode[];
}

/** Runs after the native pipe-table tokenizer, so tables keep native ownership. */
function lineBlock(this: Parser, eat: Eat, source: string, silent?: boolean) {
  if (!/^ {0,3}\| /.test(source)) return;
  if (silent) return true;
  const start = eat.now(),
    children: NativeNode[] = [];
  let offset = 0,
    row = 0;
  while (offset < source.length) {
    const line = /^[^\n]*/.exec(source.slice(offset))![0],
      prefix = /^ {0,3}\| /.exec(line)?.[0];
    if (!prefix) break;
    const point = nativeLinePoint(this, start, row),
      content = line.slice(prefix.length),
      contentStart = advance(point, prefix);
    const child: NativeNode = {
      type: 'paragraph',
      data: { hName: 'div', hProperties: { className: 'line' } },
      position: { start: point, end: advance(point, line) },
      children: this.tokenizeInline(content, contentStart),
      presentation: {
        feature: 'lineBlocks',
        attributes: { className: 'extended-markdown-line' },
        hidden: [{ start: point, end: contentStart }],
      },
    };
    children.push(child);
    offset += line.length;
    while (source[offset] === '\n' && /^ +\S/.test(source.slice(offset + 1))) {
      const next = /^[^\n]*/.exec(source.slice(offset + 1))![0];
      if (/^ {0,3}\| /.test(next)) break;
      row++;
      const indentation = /^ +/.exec(next)![0],
        from = nativeLinePoint(this, start, row);
      child.children!.push(
        { type: 'text', value: ' ' },
        ...this.tokenizeInline(next.slice(indentation.length), advance(from, indentation)),
      );
      child.presentation!.hidden.push({ start: from, end: advance(from, indentation) });
      offset += next.length + 1;
      child.position!.end = advance(from, next);
    }
    if (source[offset] !== '\n' || !/^ {0,3}\| /.test(source.slice(offset + 1))) break;
    offset++;
    row++;
  }
  return eat(source.slice(0, offset))({
    type: 'paragraph',
    data: { hName: 'div', hProperties: { className: 'line-block' } },
    children,
  });
}

const definitionMarker = (line: string) => /^ {0,2}[:~][ \t]+/.exec(line)?.[0];

function definitionList(this: Parser, eat: Eat, source: string, silent?: boolean) {
  if (!/^[^\s\n]/.test(source)) return;
  const lines: string[] = [],
    offsets = [0];
  // Most candidates are ordinary prose. Read only as far as attachment needs.
  const lineAt = (index: number): string | undefined => {
    while (lines.length <= index) {
      const start = offsets[lines.length];
      if (start > source.length) return;
      const newline = source.indexOf('\n', start);
      const end = newline < 0 ? source.length : newline;
      lines.push(source.slice(start, end));
      offsets.push(end + 1);
    }
    return lines[index];
  };
  const interrupts = (i: number) =>
    this.interruptParagraph.some(
      ([name]) =>
        name !== 'extendedDefinitionList' &&
        this.blockTokenizers[name]?.call(this, eat, source.slice(offsets[i]), true),
    );
  const termEnd = (i: number) => {
    let next = i;
    for (let line = lineAt(next); line?.trim(); line = lineAt(++next)) {
      if (/^\s/.test(line) || definitionMarker(line)) break;
      if (next > i && interrupts(next)) return;
    }
    if (next === i) return;
    const end = next;
    if (lines[next] === '') next++;
    return definitionMarker(lineAt(next) ?? '') ? end : undefined;
  };
  const begins = (i: number) => termEnd(i) !== undefined;
  if (!begins(0)) return;
  if (silent) return true;
  const start = eat.now(),
    children: NativeNode[] = [];
  const linePoint = (index: number) => nativeLinePoint(this, start, index);
  let i = 0;
  while (begins(i)) {
    const end = termEnd(i)!;
    while (i < end) {
      const termStart = linePoint(i);
      children.push({
        type: 'paragraph',
        data: { hName: 'dt' },
        position: { start: termStart, end: advance(termStart, lines[i]) },
        children: this.tokenizeInline(lines[i], termStart),
      });
      i++;
    }
    if (lines[i] === '') i++;
    while (definitionMarker(lineAt(i) ?? '')) {
      const first = i,
        prefix = definitionMarker(lines[i])!,
        body: string[] = [],
        cuts: number[] = [];
      body.push(lines[i]);
      cuts.push(prefix.length);
      i++;
      for (let line = lineAt(i); line !== undefined; line = lineAt(++i)) {
        if (definitionMarker(line) || begins(i)) break;
        if (line.trim() && /^ */.exec(line)![0].length < prefix.length && interrupts(i)) break;
        if (!line.trim()) {
          let next = i + 1;
          while (lineAt(next) === '') next++;
          const continuation = lineAt(next);
          if (!continuation || !/^\s/.test(continuation)) break;
        }
        body.push(line);
        cuts.push(Math.min(/^ */.exec(line)![0].length, prefix.length));
      }
      const bodyStart = linePoint(first),
        contentStart = advance(bodyStart, prefix);
      children.push({
        type: 'paragraph',
        data: { hName: 'dd' },
        content: 'blocks',
        position: { start: bodyStart, end: advance(bodyStart, body.join('\n')) },
        children: nativeBlockLines(
          this,
          body.map((line, index) => ({
            text: line.slice(cuts[index]),
            point: advance(linePoint(first + index), line.slice(0, cuts[index])),
          })),
        ),
        presentation: {
          feature: 'definitionLists',
          attributes: { className: 'extended-markdown-definition' },
          hidden: [{ start: bodyStart, end: contentStart }],
        },
      });
      if (lineAt(i) === '' && definitionMarker(lineAt(i + 1) ?? '')) i++;
    }
    if (lineAt(i) === '' && begins(i + 1)) i++;
  }
  const consumed = offsets[i - 1] + lines[i - 1].length;
  return eat(source.slice(0, consumed))({
    type: 'paragraph',
    data: { hName: 'dl' },
    content: 'blocks',
    children,
  });
}

export const blocks: SyntaxFeature = {
  name: 'blocks',
  blocks: {
    extendedLineBlock: { tokenize: lineBlock },
    extendedDefinitionList: { tokenize: definitionList },
  },
};
