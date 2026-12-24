import { MarkdownRenderChild, editorLivePreviewField } from 'obsidian';
import { ViewPlugin, keymap, type EditorView } from '@codemirror/view';
import { EditorState, Prec, Transaction } from '@codemirror/state';
import { ImageSizing } from './sizing';
import { relativeResize } from './resize';
import { relativeImageReset, relativeImageResetMenu } from './reset';

export class ImageRenderChild extends MarkdownRenderChild {
  private sizing?: ImageSizing;
  constructor(
    root: HTMLElement,
    private readonly enabled: () => boolean,
  ) {
    super(root);
  }
  onload() {
    this.sizing = new ImageSizing(this.containerEl, this.enabled);
  }
  onunload() {
    this.sizing?.dispose();
  }
}
export function imageEditorExtension(enabled: () => boolean) {
  const views = new WeakMap<EditorState, EditorView>();
  const active = (view: EditorView) =>
    enabled() && !!view.state.field(editorLivePreviewField, false);
  return [
    Prec.highest(
      keymap.of([
        {
          key: '0',
          run(view) {
            if (!active(view)) return false;
            return (
              relativeImageReset(
                view,
                view.contentDOM.querySelector('.image-embed.is-selected'),
              )?.() ?? false
            );
          },
        },
      ]),
    ),
    ViewPlugin.fromClass(
      class {
        readonly sizing: ImageSizing;
        private active: boolean;
        constructor(readonly view: EditorView) {
          this.active = this.enabled();
          this.sizing = new ImageSizing(view.contentDOM, () => this.active);
          views.set(view.state, view);
          view.contentDOM.addEventListener('contextmenu', this.resetMenu);
          view.contentDOM.addEventListener('dblclick', this.resetCorner, true);
        }
        private resetMenu = (event: MouseEvent) => {
          const embed = (event.target as Element).closest('.image-embed');
          if (embed && this.active) relativeImageResetMenu(this.view, event, embed);
        };
        private resetCorner = (event: MouseEvent) => {
          const corner = (event.target as Element).closest('.image-resize-corner');
          if (!corner || !this.active) return;
          if (relativeImageReset(this.view, corner.closest('.image-embed'))?.()) {
            event.preventDefault();
            event.stopPropagation();
          }
        };
        private enabled() {
          return enabled() && !!this.view.state.field(editorLivePreviewField, false);
        }
        update() {
          views.set(this.view.state, this.view);
          const active = this.enabled();
          if (active === this.active) return;
          this.active = active;
          this.sizing.refresh();
        }
        destroy() {
          views.delete(this.view.state);
          this.sizing.dispose();
          this.view.contentDOM.removeEventListener('contextmenu', this.resetMenu);
          this.view.contentDOM.removeEventListener('dblclick', this.resetCorner, true);
        }
      },
    ),
    EditorState.transactionFilter.of((tr) => {
      const view = views.get(tr.startState);
      if (
        !tr.docChanged ||
        tr.annotation(Transaction.userEvent) ||
        !enabled() ||
        !view ||
        view.composing ||
        !tr.startState.field(editorLivePreviewField, false)
      )
        return tr;
      return relativeResize(view, tr);
    }),
  ];
}
