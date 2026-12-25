import { editorLivePreviewField } from 'obsidian';
import type { EditorState, Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  gutter,
  GutterMarker,
  ViewPlugin,
  WidgetType,
} from '@codemirror/view';
import { editorAnalysis } from '../../view/analysis';
import type { NumberingRegistry } from '../../core/registry';
import type { CodeNotes, DocumentModel } from '../../core/types';
import type { PresentationPatch } from '../../view/patch';
import type { FeatureHost, ReadingContext, ViewFeature } from '../../view/feature';
let sequence = 0;
/** Add a gutter beside native highlighted code; copy text and highlighting are untouched. */
function presentCodeLines(root: HTMLElement, patch: PresentationPatch) {
  for (const owner of root.querySelectorAll<HTMLElement>('[data-extended-markdown-code-lines]')) {
    const pre = owner.querySelector('pre'),
      code = pre?.querySelector('code');
    if (!pre || !code) continue;
    const { start, count, anchors } = JSON.parse(owner.dataset.extendedMarkdownCodeLines!) as {
      start: number;
      count: number;
      anchors: boolean;
    };
    const gutter = pre.ownerDocument.createElement('span');
    gutter.className = 'extended-markdown-code-gutter';
    gutter.setAttribute('aria-hidden', 'true');
    const prefix = pre.id || `extended-markdown-code-${++sequence}`;
    for (let i = 0; i < count; i++) {
      const line = pre.ownerDocument.createElement(anchors ? 'a' : 'span');
      line.textContent = String(start + i);
      if (line instanceof pre.ownerDocument.defaultView!.HTMLAnchorElement) {
        line.id = prefix + '-L' + (start + i);
        line.href = '#' + line.id;
        line.tabIndex = -1;
      }
      gutter.append(line);
    }
    const classes = [...pre.classList];
    patch.attribute(pre, 'class', [...classes, 'extended-markdown-numbered-code'].join(' '));
    pre.prepend(gutter);
    patch.inserted(gutter);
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
function presentCodeAttributes(root: HTMLElement, patch: PresentationPatch) {
  const embed = root.closest('.internal-embed');
  for (const pre of root.querySelectorAll<HTMLElement>('pre')) {
    if (pre.closest('.internal-embed') !== embed) continue;
    const filename = pre.getAttribute('filename'),
      code = pre.querySelector('code'),
      ranges = lineRanges(pre.getAttribute('emphasize-lines') ?? '');
    if (filename) {
      const label = pre.ownerDocument.createElement('div');
      label.className = 'extended-markdown-code-filename';
      label.textContent = filename;
      pre.before(label);
      patch.inserted(label);
    }
    if (!code || !ranges.length) continue;
    // A background leaves the highlighted tokens and the copied text alone.
    // Obsidian 1.9 only has the second name.
    const color = 'var(--highlight-background, var(--text-highlight-bg))';
    const stops = ranges.map(
      ([first, last]) =>
        `transparent ${first - 1}lh, ${color} ${first - 1}lh, ${color} ${last}lh, transparent ${last}lh`,
    );
    patch.attribute(
      pre,
      'class',
      [...pre.classList, 'extended-markdown-emphasized-code'].join(' '),
    );
    patch.style(
      code,
      '--extended-markdown-emphasis',
      `linear-gradient(to bottom, ${stops.join(', ')})`,
    );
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
/**
 * A layer over the code, so that highlighting and copied text are untouched. Its rows repeat the
 * text invisibly, so that each number stands at the end of its line even when lines wrap.
 */
function presentCodeNotes({ root, binding, registry, patch }: ReadingContext) {
  for (const code of root.querySelectorAll<HTMLElement>('[data-extended-markdown-code-notes]')) {
    const pre = code.closest('pre');
    if (!pre) continue;
    const { block, lines } = JSON.parse(code.dataset.extendedMarkdownCodeNotes!) as {
      block: number;
      lines: [line: number, numbers: number[]][];
    };
    const text = code.textContent!.replace(/\n$/, ''),
      notes = binding.document.codeNotes?.find((notes) => notes.text === text),
      // The same element as the code, so that a theme gives both the same size and wrapping.
      layer = pre.ownerDocument.createElement('code');
    layer.className = 'extended-markdown-code-notes';
    for (const [line, value] of text.split('\n').entries()) {
      const row = pre.ownerDocument.createElement('span'),
        marks = pre.ownerDocument.createElement('span');
      // Not a text node, or searching the page would find every line twice.
      row.dataset.line = value;
      for (const number of lines.find(([at]) => at === line)?.[1] ?? []) {
        const mark = pre.ownerDocument.createElement('span');
        mark.className = 'extended-markdown-code-note';
        mark.dataset.extendedMarkdownCodeNote = `${block}-${number}`;
        mark.textContent = noteNumber(number, notes, binding.document, registry);
        marks.append(mark);
      }
      row.append(marks);
      layer.append(row);
    }
    patch.attribute(pre, 'class', [...pre.classList, 'extended-markdown-noted-code'].join(' '));
    code.after(layer);
    patch.inserted(layer);
  }
  // Pointing at a number or an explanation marks the other one.
  for (const part of root.querySelectorAll<HTMLElement>('[data-extended-markdown-code-note]')) {
    const mark = (event: Event) => {
      const page = part.closest('.internal-embed, .markdown-preview-view, .markdown-rendered');
      for (const other of page?.querySelectorAll(
        `[data-extended-markdown-code-note="${part.dataset.extendedMarkdownCodeNote}"]`,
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
  toDOM(view: EditorView) {
    const root = view.dom.ownerDocument.createElement('span');
    for (const { number, label } of this.notes) {
      const mark = view.dom.ownerDocument.createElement('span');
      mark.className = 'extended-markdown-code-note';
      mark.textContent = number;
      // Obsidian shows this as a tooltip.
      mark.setAttribute('aria-label', label);
      root.append(mark);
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
      if (state.selection.ranges.some((range) => range.from <= line.to && range.to >= line.from))
        continue;
      const shown = numbers.map((number) => ({
        number: noteNumber(number, notes, document!, registry),
        label: notes.labels[number],
      }));
      marks.push(Decoration.replace({ widget: new NoteMarks(shown) }).range(from, to));
    }
  return Decoration.set(marks, true);
}
class LineNumber extends GutterMarker {
  constructor(readonly number: number) {
    super();
  }
  eq(other: LineNumber) {
    return this.number === other.number;
  }
  toDOM(view: EditorView) {
    const span = view.dom.ownerDocument.createElement('span');
    span.textContent = String(this.number);
    return span;
  }
}
function codeAttributeLines(state: EditorState, document?: DocumentModel) {
  const lines: Range<Decoration>[] = [];
  for (const { attributes, from, to } of document?.markup ?? []) {
    const { filename, 'emphasize-lines': emphasized } = attributes;
    if (!filename && !emphasized) continue;
    const fence = state.doc.lineAt(from);
    if (!/`{3}|~{3}/.test(fence.text)) continue;
    // While the cursor is in the block, Obsidian shows the fence itself.
    if (filename && !state.selection.ranges.some((range) => range.from <= to && range.to >= from))
      lines.push(
        Decoration.line({
          attributes: { 'data-extended-markdown-code-filename': filename },
        }).range(fence.from),
      );
    const count = state.doc.lineAt(to).number - fence.number - 1;
    for (const [first, last] of lineRanges(emphasized ?? ''))
      for (let line = first; line <= Math.min(last, count); line++)
        lines.push(
          Decoration.line({ class: 'extended-markdown-emphasized-line' }).range(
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
      class: 'extended-markdown-code-lines',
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
