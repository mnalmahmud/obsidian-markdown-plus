import { editorLivePreviewField, setIcon } from 'obsidian';
import type { EditorState, Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  gutter,
  GutterMarker,
  ViewPlugin,
  WidgetType,
} from '@codemirror/view';
import { inlineLanguages } from './inline';
import { editorAnalysis, selected } from '../../view/analysis';
import type { NumberingRegistry } from '../../core/registry';
import type { CodeNotes, DocumentModel } from '../../core/types';
import type { PresentationPatch } from '../../view/patch';
import type { FeatureHost, ReadingContext, ViewFeature } from '../../view/feature';
let sequence = 0;
/**
 * A layer over the code with one row for each line, so that highlighting and copied text are
 * untouched. The rows repeat the text invisibly, so they wrap where the code wraps.
 */
function codeRows(code: HTMLElement, patch: PresentationPatch): HTMLElement[] {
  const known = code.nextElementSibling;
  if (known?.matches('.markdown-plus-code-rows')) return [...known.children] as HTMLElement[];
  // The same element as the code, so that a theme gives both the same size and wrapping.
  const layer = createEl('code', 'markdown-plus-code-rows');
  const rows = code.textContent
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => {
      const row = createSpan();
      // Not a text node, or searching the page would find every line twice.
      row.dataset.line = line;
      return row;
    });
  layer.append(...rows);
  code.after(layer);
  patch.inserted(layer);
  const pre = code.parentElement!;
  patch.attribute(pre, 'class', [...pre.classList, 'markdown-plus-code-lines'].join(' '));
  return rows;
}
function presentCodeLines(root: HTMLElement, patch: PresentationPatch) {
  for (const owner of root.querySelectorAll<HTMLElement>('[data-markdown-plus-code-lines]')) {
    const pre = owner.querySelector('pre'),
      code = pre?.querySelector('code');
    if (!pre || !code) continue;
    const { start, count, anchors } = JSON.parse(owner.dataset.markdownPlusCodeLines!) as {
      start: number;
      count: number;
      anchors: boolean;
    };
    const prefix = pre.id || `markdown-plus-code-${++sequence}`;
    for (const [i, row] of codeRows(code, patch).entries()) {
      const number = String(start + i),
        id = prefix + '-L' + number;
      row.append(
        createEl(anchors ? 'a' : 'span', {
          cls: 'markdown-plus-code-number',
          text: number,
          attr: { 'aria-hidden': 'true', ...(anchors && { id, href: '#' + id, tabindex: '-1' }) },
        }),
      );
    }
    patch.style(
      pre,
      '--markdown-plus-code-digits',
      String(Math.max(String(start).length, String(start + count - 1).length)),
    );
  }
}
/** `2,5-7` as ascending first and last lines. The first line of the code is 1. */
function lineRanges(value: string): [first: number, last: number][] {
  return value
    .split(',')
    .map((part) => part.split('-').map(Number))
    .map(([first, last = first]): [number, number] => [first, last])
    .filter(([first, last]) => first > 0 && last >= first)
    .sort((a, b) => a[0] - b[0]);
}
/** `a, b` as the places of these words in a line of code. */
function wordRanges(line: string, value: string): [from: number, to: number][] {
  const words = value
    .split(',')
    .map((word) => word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean);
  if (!words.length) return [];
  const part = /[\p{L}\p{N}_]/u,
    // Longer words first, so that `getItem` wins over `get`.
    pattern = new RegExp(words.sort((a, b) => b.length - a.length).join('|'), 'g');
  return [...line.matchAll(pattern)]
    .map(({ 0: { length }, index }): [number, number] => [index, index + length])
    .filter(
      ([from, to]) =>
        !(part.test(line[from]) && part.test(line[from - 1] ?? '')) &&
        !(part.test(line[to - 1]) && part.test(line[to] ?? '')),
    );
}
const lineCount = (count: number) => `${count} ${count === 1 ? 'line' : 'lines'}`;
/** A button that shows and hides the code. Printed pages always have the code. */
function foldCode(
  pre: HTMLElement,
  filename: string | null,
  lines: number,
  patch: PresentationPatch,
) {
  const button = createEl('button', {
    cls: 'clickable-icon markdown-plus-code-fold',
    attr: { 'aria-expanded': 'false' },
  });
  button.createSpan({ text: [filename, lineCount(lines)].filter(Boolean).join(' · ') });
  setIcon(button.createSpan('collapse-icon'), 'right-triangle');
  button.addEventListener('click', () =>
    button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true')),
  );
  pre.before(button);
  patch.inserted(button);
}
function presentCodeAttributes(root: HTMLElement, patch: PresentationPatch) {
  const embed = root.closest('.internal-embed');
  for (const pre of root.querySelectorAll<HTMLElement>('pre')) {
    if (pre.closest('.internal-embed') !== embed) continue;
    const filename = pre.getAttribute('filename'),
      code = pre.querySelector('code'),
      ranges = lineRanges(pre.getAttribute('emphasize-lines') ?? ''),
      words = pre.getAttribute('emphasize-words') ?? '';
    if (code && pre.classList.contains('fold'))
      foldCode(pre, filename, code.textContent.replace(/\n$/, '').split('\n').length, patch);
    else if (filename) {
      const label = createDiv({ cls: 'markdown-plus-code-filename', text: filename });
      pre.before(label);
      patch.inserted(label);
    }
    if (!code || !(ranges.length || words)) continue;
    for (const [i, row] of codeRows(code, patch).entries()) {
      if (ranges.some(([first, last]) => i + 1 >= first && i + 1 <= last))
        row.className = 'markdown-plus-emphasized-line';
      const line = row.dataset.line ?? '',
        found = wordRanges(line, words);
      if (!found.length) continue;
      const pieces = found.flatMap(([from, to], index) => [
        createSpan({ attr: { 'data-line': line.slice(found[index - 1]?.[1] ?? 0, from) } }),
        createSpan({
          cls: 'markdown-plus-emphasized-word',
          attr: { 'data-line': line.slice(from, to) },
        }),
      ]);
      row.dataset.line = '';
      row.prepend(...pieces, createSpan({ attr: { 'data-line': line.slice(found.at(-1)![1]) } }));
    }
  }
}
/** Numbers in the numerals that the list of explanations uses. */
function noteNumber(
  number: number,
  notes: CodeNotes | undefined,
  document: DocumentModel,
  registry: NumberingRegistry,
) {
  const list = notes && document.lists.find(({ line }) => line === notes.list);
  return list ? registry.format(number, list.context.system).text : String(number);
}
function presentCodeNotes({ root, binding, registry, patch }: ReadingContext) {
  for (const code of root.querySelectorAll<HTMLElement>('[data-markdown-plus-code-notes]')) {
    const pre = code.closest('pre');
    if (!pre) continue;
    const { block, lines } = JSON.parse(code.dataset.markdownPlusCodeNotes!) as {
      block: number;
      lines: [line: number, numbers: number[]][];
    };
    const text = code.textContent.replace(/\n$/, ''),
      notes = binding.document.codeNotes?.find((notes) => notes.text === text),
      rows = codeRows(code, patch);
    for (const [line, numbers] of lines) {
      const marks = createSpan('markdown-plus-code-marks');
      for (const number of numbers) {
        const mark = createSpan({
          cls: 'markdown-plus-code-note',
          text: noteNumber(number, notes, binding.document, registry),
        });
        mark.dataset.markdownPlusCodeNote = `${block}-${number}`;
        marks.append(mark);
      }
      rows[line]?.append(marks);
    }
  }
  // Pointing at a number or an explanation marks the other one.
  for (const part of root.querySelectorAll<HTMLElement>('[data-markdown-plus-code-note]')) {
    const mark = (event: Event) => {
      const page = part.closest('.internal-embed, .markdown-preview-view, .markdown-rendered');
      for (const other of page?.querySelectorAll(
        `[data-markdown-plus-code-note="${part.dataset.markdownPlusCodeNote}"]`,
      ) ?? [])
        other.classList.toggle('is-active', event.type === 'mouseenter');
    };
    part.addEventListener('mouseenter', mark);
    part.addEventListener('mouseleave', mark);
    patch.cleanup(() => {
      part.removeEventListener('mouseenter', mark);
      part.removeEventListener('mouseleave', mark);
      part.classList.remove('is-active');
    });
  }
}
class NoteMarks extends WidgetType {
  constructor(readonly notes: readonly { number: string; label: string }[]) {
    super();
  }
  eq(other: NoteMarks) {
    return JSON.stringify(this.notes) === JSON.stringify(other.notes);
  }
  toDOM() {
    const root = createSpan();
    for (const { number, label } of this.notes) {
      // Obsidian shows the label as a tooltip.
      root.append(
        createSpan({
          cls: 'markdown-plus-code-note',
          text: number,
          attr: { 'aria-label': label },
        }),
      );
    }
    return root;
  }
  ignoreEvent() {
    return false;
  }
}
/** Each marker is its number until the cursor is on that line. */
function codeNoteMarks(state: EditorState, registry: NumberingRegistry, document?: DocumentModel) {
  const marks: Range<Decoration>[] = [];
  for (const notes of document?.codeNotes ?? [])
    for (const { from, to, numbers } of notes.markers) {
      const line = state.doc.lineAt(from);
      if (selected(state, line)) continue;
      const shown = numbers.map((number) => ({
        number: noteNumber(number, notes, document!, registry),
        label: notes.labels[number],
      }));
      marks.push(Decoration.replace({ widget: new NoteMarks(shown) }).range(from, to));
    }
  return Decoration.set(marks, true);
}
class FoldedCode extends WidgetType {
  constructor(readonly lines: number) {
    super();
  }
  eq(other: FoldedCode) {
    return this.lines === other.lines;
  }
  toDOM(view: EditorView) {
    const root = createSpan({ cls: 'markdown-plus-code-fold', text: lineCount(this.lines) });
    root.prepend(createSpan('collapse-icon'));
    setIcon(root.firstElementChild as HTMLElement, 'right-triangle');
    root.addEventListener('mousedown', (event) => {
      event.preventDefault();
      // The cursor in the code opens it.
      const at = view.state.doc.lineAt(view.posAtDOM(root));
      view.dispatch({ selection: { anchor: view.state.doc.line(at.number + 1).from } });
      view.focus();
    });
    return root;
  }
}
class LineNumber extends GutterMarker {
  constructor(readonly number: number) {
    super();
  }
  eq(other: LineNumber) {
    return this.number === other.number;
  }
  toDOM() {
    return createSpan({ text: String(this.number) });
  }
}
function codeAttributeLines(state: EditorState, document?: DocumentModel) {
  const lines: Range<Decoration>[] = [];
  for (const { attributes, from, to } of document?.markup ?? []) {
    const {
      filename,
      className,
      'emphasize-lines': emphasized,
      'emphasize-words': words,
    } = attributes;
    const fold = className?.split(/\s+/).includes('fold');
    if (!filename && !emphasized && !words && !fold) continue;
    const fence = state.doc.lineAt(from);
    if (!/`{3}|~{3}/.test(fence.text)) continue;
    // While the cursor is in the block, Obsidian shows the fence itself.
    if (filename && !selected(state, { from, to }))
      lines.push(
        Decoration.line({
          attributes: { 'data-markdown-plus-code-filename': filename },
        }).range(fence.from),
      );
    const count = state.doc.lineAt(to).number - fence.number - 1;
    if (fold && count > 0 && !selected(state, { from: fence.from, to })) {
      lines.push(Decoration.replace({ widget: new FoldedCode(count) }).range(fence.to, to));
      continue;
    }
    for (let line = 1; words && line <= count; line++) {
      const { from, text } = state.doc.line(fence.number + line);
      for (const [first, last] of wordRanges(text, words))
        lines.push(
          Decoration.mark({ class: 'markdown-plus-emphasized-word' }).range(
            from + first,
            from + last,
          ),
        );
    }
    for (const [first, last] of lineRanges(emphasized ?? ''))
      for (let line = first; line <= Math.min(last, count); line++)
        lines.push(
          Decoration.line({ class: 'markdown-plus-emphasized-line' }).range(
            state.doc.line(fence.number + line).from,
          ),
        );
  }
  return Decoration.set(lines, true);
}
function codeLineExtension(host: FeatureHost) {
  const analysis = editorAnalysis(host);
  return [
    analysis.extension,
    inlineLanguages(host),
    EditorView.decorations.compute([analysis.field, editorLivePreviewField, 'selection'], (state) =>
      codeAttributeLines(
        state,
        state.field(editorLivePreviewField, false)
          ? state.field(analysis.field).document
          : undefined,
      ),
    ),
    EditorView.decorations.compute([analysis.field, editorLivePreviewField, 'selection'], (state) =>
      codeNoteMarks(
        state,
        host.registry,
        state.field(editorLivePreviewField, false)
          ? state.field(analysis.field).document
          : undefined,
      ),
    ),
    // CodeMirror does not pass on events from Obsidian's copy label.
    ViewPlugin.define((view) => {
      const copy = (event: Event) => {
        const label = (event.target as HTMLElement).closest('.code-block-flair');
        if (!label || !view.state.field(editorLivePreviewField, false)) return;
        const at = view.posAtDOM(label),
          notes = view.state
            .field(analysis.field)
            .document?.codeNotes?.find(({ from, to }) => from <= at && at <= to);
        // Obsidian has just copied the code with its markers.
        if (notes) void label.ownerDocument.defaultView?.navigator.clipboard.writeText(notes.text);
      };
      view.dom.addEventListener('click', copy);
      return { destroy: () => view.dom.removeEventListener('click', copy) };
    }),
    gutter({
      class: 'markdown-plus-code-lines',
      lineMarkerChange(update) {
        return (
          update.state.field(analysis.field, false) !==
          update.startState.field(analysis.field, false)
        );
      },
      lineMarker(view, line) {
        if (!view.state.field(editorLivePreviewField, false)) return null;
        const model = view.state.field(analysis.field).document;
        for (const mark of model?.markup ?? []) {
          if (!mark.codeLines) continue;
          const first = view.state.doc.lineAt(mark.from).number + 1,
            current = view.state.doc.lineAt(line.from).number;
          if (current >= first && current < first + mark.codeLines.count)
            return new LineNumber(mark.codeLines.start + current - first);
        }
        return null;
      },
    }),
  ];
}

export const codeView: ViewFeature = {
  name: 'code',
  present: (context) => {
    const { root, patch } = context;
    presentCodeNotes(context);
    presentCodeLines(root, patch);
    presentCodeAttributes(root, patch);
  },
  editor: codeLineExtension,
};
