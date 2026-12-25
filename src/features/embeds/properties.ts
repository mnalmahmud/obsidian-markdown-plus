import { syntaxTree } from '@codemirror/language';
import { Prec, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
} from '@codemirror/view';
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
import { propertyLink, propertyText, propertyValue } from './property';

/** The note whose Properties a link such as `#:price` or `Prices#:price` reads. */
export function propertyFile(app: App, path: string, sourcePath: string): TFile | null {
  return path
    ? app.metadataCache.getFirstLinkpathDest(path, sourcePath)
    : app.vault.getFileByPath(sourcePath);
}

interface Shown {
  readonly link: string;
  readonly path?: string;
  /** Nothing when the property is missing, empty or nested. */
  readonly texts?: string[];
}
function read(app: App, link: string, sourcePath: string): Shown {
  const target = propertyLink(link)!,
    file = propertyFile(app, target.path, sourcePath),
    properties = file && app.metadataCache.getFileCache(file)?.frontmatter;
  return { link, path: file?.path, texts: propertyText(propertyValue(properties, target.name)) };
}

function display(app: App, element: HTMLElement, { link, path, texts }: Shown): void {
  element.empty();
  element.classList.toggle('extended-markdown-missing-property', !texts);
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
  if (!texts) element.append(`No value for ${link.replace('#:', ' > ').replace(/^ > /, '')}`);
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
    attr: { 'aria-label': 'Open Properties' },
  });
  setIcon(source, 'lucide-maximize-2');
  activate(
    source,
    (event) =>
      void app.workspace.openLinkText(path, path, Keymap.isModEvent(event), {
        eState: { line: 0 },
      }),
  );
}

/** The values in one rendered section. They follow the Properties they come from. */
class PropertyValues extends MarkdownRenderChild {
  constructor(
    root: HTMLElement,
    private readonly app: App,
    private readonly values: readonly HTMLElement[],
    private readonly sourcePath: string,
  ) {
    super(root);
  }
  onload() {
    this.show();
    this.registerEvent(this.app.metadataCache.on('changed', (file) => this.show(file.path)));
  }
  private show(changed?: string) {
    for (const element of this.values) {
      const shown = read(this.app, element.dataset.extendedMarkdownProperty!, this.sourcePath);
      if (changed === undefined || shown.path === changed) display(this.app, element, shown);
    }
  }
}

export function readingProperties(host: FeatureHost): void {
  host.registerMarkdownPostProcessor((root, context) => {
    const values = [...root.querySelectorAll<HTMLElement>('[data-extended-markdown-property]')];
    if (values.length)
      context.addChild(new PropertyValues(root, host.app, values, context.sourcePath));
  });
}

class PropertyWidget extends WidgetType {
  constructor(
    readonly app: App,
    readonly shown: Shown,
  ) {
    super();
  }
  eq(other: PropertyWidget) {
    return JSON.stringify(this.shown) === JSON.stringify(other.shown);
  }
  toDOM(view: EditorView) {
    const element = view.dom.ownerDocument.createElement('span');
    element.className = 'extended-markdown-property';
    display(this.app, element, this.shown);
    return element;
  }
  ignoreEvent() {
    return false;
  }
}

const focusChanged = StateEffect.define<null>();
const propertyEmbed = /!\[\[([^[\]|#\n]*#:[^[\]|#\n]+)(?:\|[^[\]\n]*)?\]\]/g;

/** Live Preview shows the value until the cursor enters the embed. */
export function editorProperties(host: FeatureHost): Extension {
  const find = (state: EditorState) => [...state.sliceDoc().matchAll(propertyEmbed)];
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
        const widget = new PropertyWidget(host.app, read(host.app, match[1], path)),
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
  const follow = ViewPlugin.define((view) => {
    const saved = host.app.metadataCache.on('changed', () => view.dispatch({}));
    return { destroy: () => host.app.metadataCache.offref(saved) };
  });
  return [values, follow, EditorView.focusChangeEffect.of(() => focusChanged.of(null))];
}
