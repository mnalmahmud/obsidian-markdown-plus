import type { EditorView } from '@codemirror/view';
import { imageDimensions } from './sizing';
import { enableImageReset } from '../../obsidian/image-menu';

export function relativeImageReset(view: EditorView, embed: Element | null | undefined) {
  if (!embed || view.state.readOnly || view.composing || !view.contentDOM.contains(embed)) return;
  const img = embed.querySelector('img[data-extended-markdown-relative-image]');
  if (!img || embed.closest('.extended-markdown-block-preview')) return;
  const { doc } = view.state;
  const from = view.posAtDOM(embed);
  const source = doc.sliceString(from, doc.lineAt(from).to);
  const wiki = /^!\[\[([^\]\n]+)\]\]/.exec(source);
  const markdown = !wiki && /^!\[((?:\\.|[^\]\\\n])*)\]\(/.exec(source);
  const match = wiki || markdown;
  if (!match) return;
  const label = match[1];
  const separator = label.lastIndexOf('|');
  const original = imageDimensions(label.slice(separator + 1));
  const rendered = imageDimensions(embed.getAttribute('alt') ?? img.getAttribute('alt') ?? '');
  if (
    (wiki && separator < 0) ||
    !original ||
    original.width !== rendered?.width ||
    original.height !== rendered?.height
  )
    return;
  const offset = from + (wiki ? 3 : 2);
  return () => {
    if (view.state.doc !== doc || view.state.readOnly || view.composing) return false;
    view.dispatch({
      changes: { from: offset + Math.max(0, separator), to: offset + label.length },
      userEvent: 'input.image-reset',
    });
    return true;
  };
}

export function relativeImageResetMenu(view: EditorView, event: MouseEvent, embed: Element) {
  // The host already supplies Reset size when the image has a native width attribute.
  if (!embed.querySelector('.image-resize-corner') || embed.querySelector('img[width]')) return;
  const reset = relativeImageReset(view, embed);
  if (reset) enableImageReset(event, reset);
}
