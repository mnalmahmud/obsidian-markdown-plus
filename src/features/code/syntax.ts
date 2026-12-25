import { plainLabel } from '../../core/labels';
import { literal, type NativeNode } from '../../core/syntax';
import type { SyntaxFeature } from '../../document/feature';

function numberLines(root: NativeNode): void {
  const visit = (node: NativeNode) => {
    if (node.children?.[0]?.type === 'code') {
      const classes = node.presentation?.attributes.className?.split(/\s+/) ?? [];
      if (classes.includes('numberLines') || classes.includes('number-lines')) {
        const lines = {
          start: Number(node.presentation?.attributes.startFrom ?? 1),
          count: (node.children[0].value ?? '').split('\n').length,
          anchors: classes.includes('lineAnchors') || classes.includes('line-anchors'),
        };
        node.codeLines = lines;
        node.data ??= {};
        node.data.hProperties = {
          ...node.data.hProperties,
          'data-markdown-plus-code-lines': JSON.stringify(lines),
        };
      }
    }
    if (!literal.has(node.type)) node.children?.forEach(visit);
  };
  visit(root);
}

const numbers = String.raw`<\d+>(?:[ \t]*<\d+>)*`;
/** One or more `<1>` at the end of a line, alone or as the only text of a comment. */
const noteMarker = new RegExp(
  String.raw`(?:^|[ \t]+)((?:(?:\/\/|--|#|%|;+)[ \t]*)?${numbers}|\/\*[ \t]*${numbers}[ \t]*\*\/|<!--[ \t]*${numbers}[ \t]*-->)[ \t]*$`,
);

/** Match the markers in a code block with the numbered list right below it. */
function annotateCode(root: NativeNode): void {
  let index = 0;
  const visit = (node: NativeNode) => {
    node.children?.forEach((child, at) => {
      const code = child.type === 'code' ? child : child.children?.[0],
        list = node.children![at + 1];
      if (
        code?.type === 'code' &&
        list?.type === 'list' &&
        list.ordered &&
        !list.exampleList &&
        (list.numbering?.style ?? 'decimal') === 'decimal'
      )
        annotate(code, list);
      if (!literal.has(child.type)) visit(child);
    });
  };
  const annotate = (code: NativeNode, list: NativeNode) => {
    const labels = Object.fromEntries(
      list.children!.map((item, at) => [(list.start ?? 1) + at, plainLabel(item).trim()]),
    );
    const lines: NonNullable<NativeNode['codeNotes']>['lines'] = [];
    const text = (code.value ?? '')
      .split('\n')
      .map((value, line) => {
        const match = noteMarker.exec(value),
          numbers = [...(match?.[1].matchAll(/<(\d+)>/g) ?? [])].map(([, number]) =>
            Number(number),
          );
        if (!match || !numbers.every((number) => number in labels)) return value;
        lines.push({ line, marker: match[1], numbers });
        return value.slice(0, match.index);
      })
      .join('\n');
    if (!lines.length) return;
    const block = index++;
    code.codeNotes = { text, lines, labels, list: list.position!.start.line - 1 };
    code.value = text;
    const mark = (node: NativeNode, name: string, value: string) => {
      node.data = { ...node.data, hProperties: { ...node.data?.hProperties, [name]: value } };
    };
    mark(
      code,
      'data-markdown-plus-code-notes',
      JSON.stringify({ block, lines: lines.map(({ line, numbers }) => [line, numbers]) }),
    );
    list.children!.forEach((item, at) =>
      mark(item, 'data-markdown-plus-code-note', `${block}-${(list.start ?? 1) + at}`),
    );
  };
  visit(root);
}

/** `` `code`{.js} `` gets the class that Obsidian colors code by. */
function nameLanguages(node: NativeNode): void {
  const language = node.presentation?.attributes.className?.split(/\s+/)[0];
  if (node.type === 'inlineCode' && language)
    node.data = {
      ...node.data,
      hProperties: { ...node.data?.hProperties, className: `language-${language}` },
    };
  if (!literal.has(node.type)) node.children?.forEach(nameLanguages);
}

export const code: SyntaxFeature = {
  name: 'code',
  resolve: (root) => {
    numberLines(root);
    annotateCode(root);
    nameLanguages(root);
  },
};
