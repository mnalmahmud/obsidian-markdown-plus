import { literal, type NativeNode } from '../../core/syntax';
import {
  LineReader,
  nativeLinePoint,
  nativeBlockLines,
  type NativeBlockParser,
} from '../../core/fragments';
import { advancePoint, type SourcePoint } from '../../core/positions';
type Eat = { (source: string): (node: NativeNode) => NativeNode; now(): SourcePoint };
const marker = /^ {0,3}\((\d*)@([\p{L}\p{N}_-]*)\)[ \t]+/u;

export function exampleList(this: NativeBlockParser, eat: Eat, source: string, silent?: boolean) {
  if (!marker.test(source)) return;
  const reset = marker.exec(source)?.[1];
  if (reset && (!Number.isSafeInteger(Number(reset)) || Number(reset) < 1)) return;
  if (silent) return true;
  const start = eat.now(),
    lines = new LineReader(source),
    children: NativeNode[] = [];
  const point = (row: number, column = 0) => nativeLinePoint(this, start, row, column);
  let row = 0;
  while (marker.test(lines.at(row) ?? '')) {
    const match = marker.exec(lines.at(row)!)!,
      first = row,
      body = [{ text: lines.at(row)!.slice(match[0].length), point: point(row, match[0].length) }];
    row++;
    for (let line = lines.at(row); line !== undefined; line = lines.at(++row)) {
      if (marker.test(line)) break;
      if (!line.trim()) {
        let next = row + 1;
        while (lines.at(next) === '') next++;
        if (!/^ {4}|^\t/.test(lines.at(next) ?? '')) break;
      } else if (!/^ {4}|^\t/.test(line)) break;
      const cut = line.startsWith('\t') ? 1 : Math.min(4, /^ */.exec(line)![0].length);
      body.push({ text: line.slice(cut), point: point(row, cut) });
    }
    const end = advancePoint(point(row - 1), lines.at(row - 1)!);
    children.push({
      type: 'listItem',
      example: { label: match[2] || undefined, reset: match[1] ? Number(match[1]) : undefined },
      position: { start: point(first), end },
      children: nativeBlockLines(this, body),
    });
    if (lines.at(row) === '' && marker.test(lines.at(row + 1) ?? '')) row++;
  }
  const length = lines.offsets[row - 1] + lines.at(row - 1)!.length;
  return eat(source.slice(0, length))({
    type: 'list',
    ordered: true,
    start: 1,
    exampleList: true,
    data: { hProperties: { style: 'list-style-type:extended-markdown-list-decimal-parens' } },
    numbering: { style: 'decimal', prefix: '(', suffix: ') ' },
    children,
  });
}

export function exampleReference(eat: Eat, source: string, silent?: boolean) {
  const match = /^\(@([\p{L}\p{N}_-]+)\)/u.exec(source);
  if (!match) return;
  if (silent) return true;
  return eat(match[0])({
    type: 'paragraph',
    exampleReference: match[1],
    data: {
      hName: 'a',
      hProperties: {
        'data-extended-markdown-example-reference': match[1],
        href: '#extended-markdown-example-' + encodeURIComponent(match[1]),
      },
    },
    value: undefined,
    children: [{ type: 'text', value: match[0] }],
  });
}
exampleReference.locator = (source: string, from: number) => source.indexOf('(@', from);
exampleReference.notInLink = true;

export function resolveExamples(root: NativeNode): void {
  const labels = new Map<string, number>(),
    references: NativeNode[] = [];
  let next = 1;
  const visit = (node: NativeNode) => {
    if (node.exampleList) {
      const first = node.children?.[0]?.example;
      node.start = first?.reset ?? (first?.label ? labels.get(first.label) : undefined) ?? next;
      node.children?.forEach((item, index) => {
        const ordinal = node.start! + index,
          label = item.example?.label;
        const registered = label && labels.has(label);
        if (label && !registered) labels.set(label, ordinal);
        if (label)
          item.data = {
            ...item.data,
            hProperties: {
              ...item.data?.hProperties,
              ...(!registered
                ? { id: 'extended-markdown-example-' + encodeURIComponent(label) }
                : {}),
              'data-extended-markdown-example-label': label,
            },
          };
        if (!(node.children?.length === 1 && registered && first?.reset === undefined))
          next = ordinal + 1;
      });
    }
    if (node.exampleReference) references.push(node);
    if (!literal.has(node.type)) node.children?.forEach(visit);
  };
  visit(root);
  references.forEach((node) => {
    const ordinal = labels.get(node.exampleReference!);
    if (ordinal === undefined) {
      node.data = {
        hName: 'a',
        hProperties: { 'data-extended-markdown-example-reference': node.exampleReference },
      };
      (root.diagnostics ??= []).push(`Unknown example reference: ${node.exampleReference}`);
      return;
    }
    node.children = [{ type: 'text', value: `(${ordinal})` }];
    node.presentation = {
      feature: 'exampleLists',
      text: `(${ordinal})`,
      attributes: {},
      hidden: [],
    };
  });
}
