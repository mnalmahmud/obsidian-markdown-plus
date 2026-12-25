import { syntaxTree } from '@codemirror/language';
import { StateEffect, type Range } from '@codemirror/state';
import {
  Decoration,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from '@codemirror/view';
import {
  Keymap,
  MarkdownRenderChild,
  editorInfoField,
  editorLivePreviewField,
  parseLinktext,
  type MarkdownFileInfo,
} from 'obsidian';
import { blockLabelKind, targetName } from '../../document/references';
import { numbersChanged, type FeatureHost } from '../../view/feature';
import { selected } from '../../view/analysis';

/** The note that a link such as `#^fig-flow` or `Other note#^fig-flow` leads to. */
function linkedNote(host: FeatureHost, link: string, sourcePath: string) {
  const { path } = parseLinktext(link);
  return path
    ? host.app.metadataCache.getFirstLinkpathDest(path, sourcePath)
    : host.app.vault.getFileByPath(sourcePath);
}

/** The number behind such a link, as "Figure 1". */
async function linkedLabel(
  host: FeatureHost,
  link: string,
  sourcePath: string,
): Promise<string | undefined> {
  const file = linkedNote(host, link, sourcePath);
  if (!host.ready || file?.extension !== 'md') return;
  try {
    const source = await host.vault.current(file.path);
    if (source === undefined) return;
    const id = parseLinktext(link).subpath.slice(2);
    return targetName(id, await host.documents.prepare(source), host.registry);
  } catch (error) {
    host.reportAnalysisError(error);
  }
}

/** Obsidian's own links in one rendered section. Only their default text changes. */
class NumberedLinks extends MarkdownRenderChild {
  private pending = Promise.resolve();
  constructor(
    root: HTMLElement,
    private readonly host: FeatureHost,
    private readonly links: readonly { element: HTMLElement; text: string; id: string }[],
    private readonly path: string,
  ) {
    super(root);
  }
  onload() {
    this.registerEvent(this.host.app.workspace.on(numbersChanged, () => void this.show()));
    this.registerEvent(
      this.host.app.metadataCache.on('changed', (file) => {
        if (
          this.links.some(
            ({ element }) => linkedNote(this.host, element.dataset.href!, this.path) === file,
          )
        )
          void this.show();
      }),
    );
  }
  /** One at a time, so that an older number never replaces a newer one. */
  show() {
    return (this.pending = this.pending.then(() => this.update()));
  }
  private async update() {
    for (const { element, text, id } of this.links) {
      const label = await linkedLabel(this.host, element.dataset.href!, this.path);
      const shown = label ? text.slice(0, -id.length) + label : text;
      if (element.textContent !== shown) element.textContent = shown;
    }
  }
}

export function readingBlockLinks(host: FeatureHost) {
  host.registerMarkdownPostProcessor(async (root, context) => {
    const links = [
      ...root.querySelectorAll<HTMLElement>('a.internal-link[data-href*="#^"]'),
    ].flatMap((element) => {
      const text = element.textContent ?? '',
        id = element.dataset.href!.slice(element.dataset.href!.indexOf('#^') + 1);
      return blockLabelKind(id.slice(1)) && text.endsWith(id) ? [{ element, text, id }] : [];
    });
    if (!links.length) return;
    const child = new NumberedLinks(root, host, links, context.sourcePath);
    context.addChild(child);
    await child.show();
  });
}

class LinkLabel extends WidgetType {
  constructor(
    readonly text: string,
    readonly link: string,
    readonly info: MarkdownFileInfo,
  ) {
    super();
  }
  eq(other: LinkLabel) {
    return this.text === other.text && this.link === other.link;
  }
  toDOM(view: EditorView) {
    const element = view.dom.ownerDocument.createElement('a'),
      path = this.info.file?.path ?? '';
    element.className = 'markdown-plus-text';
    element.href = '#';
    element.textContent = this.text;
    const open = (event: MouseEvent) => {
      if (event.button !== 0 && event.button !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      void this.info.app.workspace.openLinkText(this.link, path, Keymap.isModEvent(event));
    };
    // Keep the widget mounted until the pointer releases over the link.
    element.addEventListener('mousedown', (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    element.addEventListener('click', open);
    element.addEventListener('auxclick', open);
    element.addEventListener('mouseover', (event) =>
      this.info.app.workspace.trigger('hover-link', {
        event,
        source: 'editor',
        hoverParent: this.info,
        targetEl: element,
        linktext: this.link,
        sourcePath: path,
      }),
    );
    return element;
  }
  ignoreEvent() {
    return true;
  }
}

const labelsChanged = StateEffect.define<null>();
const blockLink = /(!?)\[\[([^[\]|#\n]*)(#\^([a-z]+-[\w-]+))\]\]/g;

/** Live Preview shows the number in place of the block ID until the cursor enters the link. */
export function editorBlockLinks(host: FeatureHost) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      private labels = new Map<string, string | undefined>();
      private links = new Set<string>();
      private timer = 0;
      private request = 0;
      private saved = host.app.metadataCache.on('changed', () => this.schedule());
      private renumbered = host.app.workspace.on(numbersChanged, () => this.schedule());
      constructor(readonly view: EditorView) {
        this.build();
      }
      update(update: ViewUpdate) {
        if (update.docChanged) this.schedule();
        this.build();
      }
      destroy() {
        this.request++;
        window.clearTimeout(this.timer);
        host.app.metadataCache.offref(this.saved);
        host.app.workspace.offref(this.renumbered);
      }
      private schedule(delay = 300) {
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => void this.read(), delay);
      }
      private async read() {
        const request = ++this.request,
          path = this.view.state.field(editorInfoField, false)?.file?.path;
        if (path === undefined || !this.links.size) return;
        const labels = new Map<string, string | undefined>();
        for (const link of [...this.links]) labels.set(link, await linkedLabel(host, link, path));
        if (request !== this.request) return;
        const changed = [...labels].some(([link, label]) => this.labels.get(link) !== label);
        this.labels = labels;
        if (changed) this.view.dispatch({ effects: labelsChanged.of(null) });
      }
      private build() {
        const { state } = this.view,
          info = state.field(editorInfoField, false),
          output: Range<Decoration>[] = [];
        this.links.clear();
        if (info && state.field(editorLivePreviewField, false) && !this.view.composing)
          for (const range of this.view.visibleRanges)
            for (const match of state.sliceDoc(range.from, range.to).matchAll(blockLink)) {
              const from = range.from + match.index,
                to = from + match[0].length;
              if (
                match[1] ||
                !blockLabelKind(match[4]) ||
                !syntaxTree(state)
                  .resolveInner(to - 2, -1)
                  .name.includes('hmd-internal-link')
              )
                continue;
              const link = match[2] + match[3],
                label = this.labels.get(link);
              this.links.add(link);
              if (label && !selected(state, { from, to }))
                output.push(
                  Decoration.replace({
                    widget: new LinkLabel((match[2] && match[2] + ' > ') + label, link, info),
                    // Obsidian hides the brackets from the same position. The first one wins.
                    inclusiveStart: true,
                  }).range(from, to),
                );
            }
        this.decorations = Decoration.set(output, true);
        if ([...this.links].some((link) => !this.labels.has(link))) this.schedule(0);
      }
    },
    { decorations: (value) => value.decorations },
  );
}
