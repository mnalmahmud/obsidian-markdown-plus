import { editorLivePreviewField } from 'obsidian';
import { gutter, GutterMarker, type EditorView } from '@codemirror/view';
import { editorAnalysis } from '../../view/analysis';
import type { DocumentModel } from '../../core/types';
import type { PresentationPatch } from '../../view/patch';
import type { ViewFeature } from '../../view/feature';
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
function codeLineExtension(host: { analyze(source: string): DocumentModel }) {
  const analysis = editorAnalysis(host);
  return [
    analysis.extension,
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
  present: ({ root, patch }) => presentCodeLines(root, patch),
  editor: codeLineExtension,
};
