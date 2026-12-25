import { StateField } from '@codemirror/state';
import { JSDOM } from 'jsdom';

/** Obsidian's global helpers, with the options that the reading view uses. */
const { document } = new JSDOM('').window;
const createEl = (tag: string, options: DomElementInfo | string = {}) => {
  const element = document.createElement(tag),
    { cls, text, attr, ...properties } = (
      typeof options === 'string' ? { cls: options } : options
    ) as Record<string, string>;
  if (cls) element.className = cls;
  if (text) element.textContent = text;
  for (const [name, value] of Object.entries({ ...properties, ...(attr as unknown as object) }))
    element.setAttribute(name, String(value));
  return element;
};
Object.assign(globalThis, {
  createEl,
  createDiv: (options?: DomElementInfo | string) => createEl('div', options),
  createSpan: (options?: DomElementInfo | string) => createEl('span', options),
});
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
  unavailable as finishRenderMath,
  unavailable as getFrontMatterInfo,
  unavailable as loadMathJax,
  unavailable as loadPrism,
  unavailable as prepareFuzzySearch,
  unavailable as prepareSimpleSearch,
  unavailable as renderMatches,
  unavailable as renderMath,
  unavailable as sortSearchResults,
  unavailable as sanitizeHTMLToDom,
  unavailable as setIcon,
  unavailable as setTooltip,
};
export const Keymap = { isModEvent: () => false };
export const parseLinktext = (text: string) => ({ path: text, subpath: '' });
