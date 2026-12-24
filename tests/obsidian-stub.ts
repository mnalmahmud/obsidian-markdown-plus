import { StateField } from '@codemirror/state';
export const editorLivePreviewField = StateField.define({ create: () => true, update: (v) => v });
export class Component {
  private cleanups: (() => void)[] = [];
  load(): void {}
  onunload(): void {}
  unload(): void {
    this.onunload();
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
  register(cleanup: () => void): void {
    this.cleanups.push(cleanup);
  }
}
export class MarkdownRenderChild extends Component {
  constructor(public containerEl: HTMLElement) {
    super();
  }
}
