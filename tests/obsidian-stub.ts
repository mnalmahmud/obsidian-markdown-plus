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
/** The features load these, but no test here uses them. */
export class Modal {}
export class Notice {}
export class Setting {}
export class ButtonComponent {}
export class EditorSuggest {}
export class AbstractInputSuggest {}
export const Platform = {};
export class FileView {}
export class MarkdownView {}
export class TFile {}
export class Menu {}
export class HoverPopover {}
export class MarkdownRenderer {}
export const editorInfoField = StateField.define({ create: () => undefined, update: (v) => v });
export const editorEditorField = StateField.define({ create: () => undefined, update: (v) => v });
const unavailable = () => {
  throw Error('This part of Obsidian is not available in these tests.');
};
export {
  unavailable as displayTooltip,
  unavailable as getFrontMatterInfo,
  unavailable as prepareFuzzySearch,
  unavailable as prepareSimpleSearch,
  unavailable as renderMatches,
  unavailable as sortSearchResults,
  unavailable as sanitizeHTMLToDom,
  unavailable as setIcon,
  unavailable as setTooltip,
};
export const Keymap = { isModEvent: () => false };
export const parseLinktext = (text: string) => ({ path: text, subpath: '' });
