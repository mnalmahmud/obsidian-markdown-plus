import { nativeText } from '../../view/native-ui';
import { syntaxTree } from '@codemirror/language';
import { Prec, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import {
  Keymap,
  MarkdownRenderChild,
  editorEditorField,
  editorInfoField,
  editorLivePreviewField,
  setIcon,
  type App,
  type TFile,
} from 'obsidian';
import type { FeatureHost } from '../../view/feature';
import { propertyText, propertyValue, valueLink } from './property';
import { findCells } from './table';
import type { Tables } from './tables';

/** The note that a link such as `#:price` or `Prices#:price` reads. */
export function valueFile(app: App, path: string, sourcePath: string): TFile | null {
  return path
    ? app.metadataCache.getFirstLinkpathDest(path, sourcePath)
    : app.vault.getFileByPath(sourcePath);
}

interface Shown {
  readonly link: string;
  /** Where the value comes from. */
  readonly path?: string;
  readonly block?: string;
  readonly texts?: string[];
  readonly cell?: HTMLElement;
  readonly several?: boolean;
}
async function read(host: FeatureHost, tables: Tables, link: string, sourcePath: string) {
  const { path, block, name } = valueLink(link)!,
    file = valueFile(host.app, path, sourcePath),
    shown: Shown = { link, path: file?.path, block };
  if (!file) return shown;
  if (block === undefined) {
    const properties = host.app.metadataCache.getFileCache(file)?.frontmatter;
    return { ...shown, texts: propertyText(propertyValue(properties, name)) };
  }
  try {
    const grid = await tables.current(file.path, block),
      cells = grid ? findCells(grid, name) : [];
    if (cells.length > 1) return { ...shown, several: true };
    return cells[0]?.hasChildNodes() ? { ...shown, cell: cells[0] } : shown;
  } catch (error) {
    host.reportAnalysisError(error);
    return shown;
  }
}

const inner = '[data-markdown-plus-value]';
function display(app: App, element: HTMLElement, shown: Shown): void {
  const { link, path, block, texts, cell, several } = shown;
  element.empty();
  element.classList.toggle('markdown-plus-missing-value', !texts && !cell);
  const activate = (target: HTMLElement, open: (event: MouseEvent) => void) => {
    // Live Preview would move the cursor here and replace the link before the click.
    target.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    const click = (event: MouseEvent) => {
      if (event.button !== 0 && event.button !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      open(event);
    };
    target.addEventListener('click', click);
    target.addEventListener('auxclick', click);
  };
  if (cell) {
    const [only, ...others] = cell.children,
      source = only?.tagName === 'P' && !others.length ? only : cell;
    element.append(...[...source.childNodes].map((node) => node.cloneNode(true)));
    // The copied button of a value inside this one does nothing.
    for (const button of element.querySelectorAll(`:scope ${inner} .markdown-embed-link`))
      button.remove();
    for (const anchor of element.querySelectorAll<HTMLAnchorElement>('a.internal-link'))
      activate(
        anchor,
        (event) =>
          void app.workspace.openLinkText(anchor.dataset.href!, path!, Keymap.isModEvent(event)),
      );
    for (const anchor of element.querySelectorAll<HTMLAnchorElement>('a.external-link'))
      activate(anchor, () => window.open(anchor.href));
  } else if (!texts)
    element.append(
      `${several ? 'Several values' : 'No value'} for ${link.replace(/#\^?/, ' > ').replace(' > :', ' > ').replace(/^ > /, '')}`,
    );
  texts?.forEach((text, index) => {
    if (index) element.append(', ');
    // Obsidian's Properties also show a link only when it is the whole value.
    const internal = /^\[\[([^[\]|]+)(?:\|([^[\]]+))?\]\]$/.exec(text);
    if (internal)
      activate(
        element.createEl('a', { cls: 'internal-link', text: internal[2] ?? internal[1] }),
        (event) => void app.workspace.openLinkText(internal[1], path!, Keymap.isModEvent(event)),
      );
    else if (/^https?:\/\/\S+$/.test(text))
      activate(element.createEl('a', { cls: 'external-link', text, href: text }), () =>
        window.open(text),
      );
    else element.append(text);
  });
  if (!path) return;
  const source = element.createSpan({
    cls: 'markdown-embed-link',
    attr: { 'aria-label': nativeText('editor.linkPopover.tooltipOpenLink', 'Open link') },
  });
  setIcon(source, 'lucide-maximize-2');
  activate(
    source,
    (event) =>
      void (block
        ? app.workspace.openLinkText(`${path}#^${block}`, path, Keymap.isModEvent(event))
        : app.workspace.openLinkText(path, path, Keymap.isModEvent(event), {
            eState: { line: 0 },
          })),
  );
}

/** The values in one place. They follow the note that they come from. */
class Values extends MarkdownRenderChild {
  private pending = Promise.resolve();
  constructor(
    root: HTMLElement,
    private readonly host: FeatureHost,
    private readonly tables: Tables,
    private readonly elements: readonly HTMLElement[],
    private readonly sourcePath: string,
  ) {
    super(root);
  }
  onload() {
    this.registerEvent(
      this.host.app.metadataCache.on('changed', (file) => void this.show(file.path)),
    );
  }
  /** One at a time, so that an older value never replaces a newer one. */
  show(changed?: string) {
    return (this.pending = this.pending.then(async () => {
      for (const element of this.elements) {
        const link = element.dataset.markdownPlusValue!,
          file = valueFile(this.host.app, valueLink(link)!.path, this.sourcePath);
        if (changed === undefined || file?.path === changed || element.querySelector(inner))
          display(
            this.host.app,
            element,
            await read(this.host, this.tables, link, this.sourcePath),
          );
      }
    }));
  }
}

export function readingValues(host: FeatureHost, tables: Tables): void {
  host.registerMarkdownPostProcessor((root, context) => {
    const elements = [...root.querySelectorAll<HTMLElement>('[data-markdown-plus-value]')];
    if (!elements.length) return;
    const values = new Values(root, host, tables, elements, context.sourcePath);
    context.addChild(values);
    return values.show();
  });
}

const widgets = new WeakMap<HTMLElement, Values>();
class ValueWidget extends WidgetType {
  constructor(
    readonly host: FeatureHost,
    readonly tables: Tables,
    readonly link: string,
    readonly sourcePath: string,
  ) {
    super();
  }
  eq(other: ValueWidget) {
    return this.link === other.link && this.sourcePath === other.sourcePath;
  }
  toDOM(view: EditorView) {
    const element = view.dom.ownerDocument.createElement('span');
    element.className = 'markdown-plus-value';
    element.dataset.markdownPlusValue = this.link;
    const values = new Values(element, this.host, this.tables, [element], this.sourcePath);
    widgets.set(element, values);
    values.load();
    void values.show();
    return element;
  }
  destroy(element: HTMLElement) {
    widgets.get(element)?.unload();
  }
  ignoreEvent() {
    return false;
  }
}

const focusChanged = StateEffect.define<null>();
const valueEmbed = /!\[\[([^[\]|#\n]*#(?:\^[\w-]+)?:[^[\]|#\n]+)(?:\|[^[\]\n]*)?\]\]/g;

/** Live Preview shows the value until the cursor enters the embed. */
export function editorValues(host: FeatureHost, tables: Tables): Extension {
  const find = (state: EditorState) => [...state.sliceDoc().matchAll(valueEmbed)];
  const decorate = (state: EditorState, matches: ReturnType<typeof find>): DecorationSet => {
    const path = state.field(editorInfoField, false)?.file?.path;
    if (!path || !matches.length || !state.field(editorLivePreviewField, false))
      return Decoration.none;
    // Obsidian hides the source again when the editor loses focus.
    const cursors = state.field(editorEditorField, false)?.hasFocus ? state.selection.ranges : [];
    return Decoration.set(
      matches.flatMap((match) => {
        const from = match.index,
          to = from + match[0].length,
          line = state.doc.lineAt(from);
        if (
          cursors.some((s) => s.from <= to && s.to >= from) ||
          !syntaxTree(state)
            .resolveInner(to - 2, -1)
            .name.includes('hmd-internal-link')
        )
          return [];
        const widget = new ValueWidget(host, tables, match[1], path),
          // Obsidian shows an embed that is alone on its line as a block. Only a block replaces it.
          block = line.from === from && line.to === to;
        return Decoration.replace({ widget, block, inclusive: true }).range(from, to);
      }),
    );
  };
  const values = StateField.define({
    create: (state) => {
      const matches = find(state);
      return { matches, decorations: decorate(state, matches) };
    },
    update: ({ matches }, { docChanged, state }) => {
      const found = docChanged ? find(state) : matches;
      return { matches: found, decorations: decorate(state, found) };
    },
    provide: (field) =>
      Prec.highest(EditorView.decorations.from(field, ({ decorations }) => decorations)),
  });
  return [values, EditorView.focusChangeEffect.of(() => focusChanged.of(null))];
}
