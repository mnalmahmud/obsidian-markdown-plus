import type { Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { imageDimensions } from './sizing';

// Native resize replaces a complete image and appends a bare pixel width to its label.
const image =
  /^(!\[\[[^\r\n]*?\|)([^|\r\n]+)(\]\])$|^(!\[(?:\\.|[^\]\\\r\n])*?\|)([^|\r\n]+)(\]\([^\r\n]*\))$/;

export function relativeResize(view: EditorView, tr: Transaction) {
  let edit: { from: number; to: number; insert: string } | undefined;
  let count = 0;
  tr.changes.iterChanges((from, to, _start, _end, inserted) => {
    count++;
    if (count !== 1 || from === to || inserted.lines !== 1) return;
    const original = tr.startState.doc.sliceString(from, to);
    if (!original.startsWith('![')) return;
    const match = image.exec(original);
    if (!match) return;
    const [, wiki, wikiSize, wikiEnd, markdown, markdownSize, markdownEnd] = match;
    const prefix = wiki ?? markdown,
      label = wikiSize ?? markdownSize,
      end = wikiEnd ?? markdownEnd;
    const size = imageDimensions(label);
    const width = /^(\d*\.?\d+)([a-z%]+)$/.exec(size?.width ?? '');
    if (!size || !width) return;
    const text = inserted.toString();
    if (!text.startsWith(prefix + label + '|') || !text.endsWith(end)) return;
    const pixels = text.slice(prefix.length + label.length + 1, -end.length);
    if (!/^\d+$/.test(pixels) || !Number(pixels)) return;

    const line = tr.startState.doc.lineAt(from);
    const candidates = [
      ...view.contentDOM.querySelectorAll<HTMLElement>(
        '.image-embed.is-selected, .image-embed:has([data-extended-markdown-relative-image="resizable"][width])',
      ),
    ].filter((node) => {
      if (
        imageDimensions(node.getAttribute('alt') ?? node.querySelector('img')?.alt ?? '')?.width !==
        size.width
      )
        return false;
      const pos = view.posAtDOM(node);
      return pos >= line.from && pos <= line.to;
    });
    const embed =
      candidates.find((node) => view.posAtDOM(node) === from) ??
      (candidates.length === 1 ? candidates[0] : undefined);
    if (!embed || !embed.querySelector('img')?.clientWidth) return;
    // Resolve the CSS unit without the embed's max-width constraint or the drag's pixel width.
    const probe = embed.ownerDocument.createElement('span');
    probe.style.cssText =
      'display:inline-block;height:0;visibility:hidden;position:relative;pointer-events:none';
    probe.style.width = size.width;
    embed.after(probe);
    const baseline = probe.getBoundingClientRect().width;
    probe.remove();
    if (baseline <= 0) return;
    const next =
      width[2] === 'px'
        ? Number(pixels)
        : Number(((Number(width[1]) * Number(pixels)) / baseline).toFixed(4));
    const height = /x(?:\d|\.)/.exec(label);
    const widthLabel = label.slice(0, height?.index);
    const leading = /^\s*/.exec(widthLabel)?.[0] ?? '';
    const trailing = /\s*$/.exec(widthLabel)?.[0] ?? '';
    edit = {
      from: from + prefix.length,
      to: from + prefix.length + (height?.index ?? label.length),
      insert: leading + next + (/[a-z%]$/.test(widthLabel.trimEnd()) ? width[2] : '') + trailing,
    };
  });
  if (count !== 1 || !edit) return tr;
  const changes = tr.startState.changes(edit);
  const mapping = tr.changes.invertedDesc.composeDesc(changes);
  return {
    changes,
    effects: tr.effects.flatMap((effect) => effect.map(mapping) ?? []),
    selection: tr.selection?.map(mapping),
    scrollIntoView: tr.scrollIntoView,
  };
}
