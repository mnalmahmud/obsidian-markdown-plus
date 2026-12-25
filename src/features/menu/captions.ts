import type { DocumentModel, Span } from '../../core/types';
import type { TextEdit } from '../../view/insert';
import { pipeTable } from './cells';

interface Block extends Span {
  readonly kind: 'fig' | 'tbl' | 'lst' | 'eq';
  /** An image has its caption and its name on its own line. */
  readonly image?: RegExpExecArray;
}
interface Change {
  readonly edits: readonly TextEdit[];
  /** The text to type over, in the changed note. */
  readonly select: Span;
}
const words = { fig: 'Figure', tbl: 'Table', lst: 'Listing' };
const imageLine =
  /^([\s>]*)(?:!\[\[([^\]|\n]+\.\w{2,5}(?:#[^\]|\n]*)?)((?:\|[^\]\n]*)?)\]\]|!\[([^\]\n]*)\]\([^)\n]+\))((?:[ \t]*\{[^}\n]*\})?)([ \t]+\^[\w-]+)?[ \t]*$/;
const size = /^\|?\s*(?:\d[\d.]*(?:px|%|[a-z]{2,3})?(?:x\d[\d.]*)?)?\s*$/;
const name = /^\^([\w-]+)$/;

function blockAt(model: DocumentModel, offset: number): Block | undefined {
  const { source } = model;
  const line = (at: number): Span => {
    const end = source.indexOf('\n', at);
    return { from: source.lastIndexOf('\n', at - 1) + 1, to: end < 0 ? source.length : end };
  };
  const around = model.protectedRanges.find(
    ({ kind, from, to }) =>
      ['code', 'math', 'html', 'comment', 'yaml'].includes(kind) && from <= offset && offset <= to,
  );
  if (around) {
    const { kind, from, to } = around;
    if (kind === 'math') return { kind: 'eq', from, to };
    if (kind !== 'code') return;
    return { kind: /^[`~]{3,} *mermaid/.test(source.slice(from, to)) ? 'fig' : 'lst', from, to };
  }
  const table = pipeTable(source, offset);
  if (table) return { kind: 'tbl', ...table };
  const here = line(offset),
    image = imageLine.exec(source.slice(here.from, here.to));
  if (!image || /\.md$/i.test(image[2] ?? '')) return;
  const blank = (at: number) => {
    if (at < 0 || at > source.length) return true;
    const { from, to } = line(at);
    return !source.slice(from, to).replace(/[\s>]/g, '');
  };
  // In a paragraph with other text, an image is no figure.
  if (blank(here.from - 1) && blank(here.to + 1)) return { kind: 'fig', ...here, image };
}

/** The paragraphs after the block that belong to it, such as `Table: Text` and `^tbl-name`. */
function following(source: string, block: Block) {
  let caption = false,
    label: string | undefined,
    at = block.to;
  const lines = source.slice(block.to).split('\n');
  let end = block.to + lines[0].length;
  for (const line of lines.slice(1)) {
    const text = line.replace(/^[\s>]+/, '').trim();
    end += line.length + 1;
    if (!text) continue;
    label = name.exec(text)?.[1];
    if (label || caption || !/^(?:[Tt]able:|Figure:|Listing:|:)[ \t]/.test(text)) break;
    caption = true;
    at = end;
    label = /[ \t]\^([\w-]+)$/.exec(text)?.[1];
    if (label) break;
  }
  // The line after the caption or the block. The new text needs an empty line before it.
  const next = source.slice(at).split('\n', 2)[1];
  return { caption, label, at, tight: !!next?.replace(/[\s>]/g, '') };
}

/** What can be added to the block at this place, so that it has a caption and a number. */
export function captionEdits(
  model: DocumentModel,
  offset: number,
): { caption?: Change; name?: Change } {
  const { source } = model,
    block = blockAt(model, offset);
  if (!block) return {};
  const { kind, image } = block;
  let number = 1;
  while (new RegExp(`\\^${kind}-${number}(?![\\w-])`).test(source)) number++;
  const id = `^${kind}-${number}`;

  if (image) {
    const [all, , path, alias = '', alt, options, label] = image,
      end = block.from + all.trimEnd().length;
    if (/#fig:/.test(options) || (label && !label.trim().startsWith('^fig-'))) return {};
    const named = label ? [] : [{ from: end, to: end, text: ' ' + id }];
    const at = block.from + all.indexOf('[') + (path === undefined ? 1 : path.length + 2);
    const text = path === undefined ? 'Caption' + (alt.trim() && '|') : '|Caption';
    const start = at + text.indexOf('Caption');
    return {
      ...(size.test(path === undefined ? alt : alias) && {
        caption: {
          edits: [{ from: at, to: at, text }, ...named],
          select: { from: start, to: start + 7 },
        },
      }),
      ...(!label && {
        name: { edits: named, select: { from: end + 6, to: end + 1 + id.length } },
      }),
    };
  }

  const { caption, label, at, tight } = following(source, block);
  if (/\{#(?:fig|tbl|lst|eq):/.test(source.slice(block.from, at).replace(/\n[^]*\n/, '\n')))
    return {};
  const before = source.slice(0, block.from).trimEnd(),
    captionAbove = kind === 'tbl' && /(?:^|\n)[\s>]*(?:[Tt]able:|:)[ \t].*$/.test(before);
  // The block can be in a callout or a list.
  const lastLine = source.slice(source.lastIndexOf('\n', block.to - 1) + 1, block.to),
    prefix = /^[\s>]*/.exec(lastLine)![0];
  const insert = (parts: string[], selected: string): Change => {
    const text =
      parts.map((part) => `\n${prefix.trimEnd()}\n${prefix}${part}`).join('') +
      (tight ? `\n${prefix.trimEnd()}` : '');
    const from = at + text.indexOf(selected);
    return { edits: [{ from: at, to: at, text }], select: { from, to: from + selected.length } };
  };
  const named = label ? [] : [id];
  // Only a table shows a caption without a number.
  const ownName = !label || label.startsWith(kind + '-') || kind === 'tbl';
  return {
    ...(kind !== 'eq' &&
      !caption &&
      !captionAbove &&
      ownName && { caption: insert([`${words[kind]}: Caption`, ...named], 'Caption') }),
    ...(!label && { name: insert(named, id.slice(kind.length + 2)) }),
  };
}
