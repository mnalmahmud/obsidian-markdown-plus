import { editorInfoField, type App, type Component, type HoverPopover } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import type { DocumentModel, Span } from '../../core/types';
import type { DocumentService } from '../../document/service';
import { projectDocument } from '../../document/projection';
import { RenderBinding } from '../../document/binding';
import { createHover, hasPagePreview } from '../../view/hover';

export const footnoteHoverSource = 'extended-markdown-footnotes';

/** Renders part of a note with the numbering of the whole note. */
interface ContentRenderer {
  renderContent(
    element: HTMLElement,
    source: string,
    binding: RenderBinding,
    path: string,
    component: Component,
  ): Promise<void>;
}

export class FootnotePreviews {
  private disposed = false;
  private readonly popovers = new Map<HoverPopover, () => void>();
  constructor(
    private readonly app: App,
    private readonly documents: DocumentService,
    private readonly reading: ContentRenderer,
    private readonly diagnostic: (message: string) => void,
  ) {}
  async show(
    view: EditorView,
    target: HTMLElement,
    offset: number,
    event: MouseEvent,
    current?: DocumentModel,
  ) {
    if (this.disposed) return;
    const info = view.state.field(editorInfoField, false);
    const file = info?.file;
    if (!file) return;
    const doc = view.state.doc;
    const source = current?.source ?? doc.toString();
    let left = false;
    const leave = () => (left = true);
    const stillCurrent = () =>
      !left && !this.disposed && target.isConnected && view.state.doc === doc;
    target.addEventListener('mouseleave', leave, { once: true });
    let document, reference;
    try {
      document = current ?? (await this.documents.prepare(source));
      if (!stillCurrent()) return;
      const footnote = document.footnotes.find(
        (f) =>
          f.references.some((r) => offset >= r.from && offset < r.to) ||
          (f.definition && offset >= f.definition.from && offset < f.definition.to),
      );
      reference = footnote?.references[0];
      if (!footnote || !reference) return;
      const definition = footnote.definition;
      const cache = this.app.metadataCache.getFileCache(file);
      if (
        definition &&
        !reference.inline &&
        hasPagePreview(this.app) &&
        cache?.footnotes?.some(
          ({ id, position }) => id === footnote.id && position.start.offset === definition.from,
        )
      ) {
        const saved = await this.app.vault.cachedRead(file).catch(() => undefined);
        if (!stillCurrent()) return;
        if (saved === source && hasPagePreview(this.app)) {
          this.app.workspace.trigger('hover-link', {
            event,
            source: footnoteHoverSource,
            hoverParent: info,
            targetEl: target,
            linktext: `#[^${footnote.id}]`,
            sourcePath: file.path,
          });
          return;
        }
      }
    } finally {
      target.removeEventListener('mouseleave', leave);
    }
    const hover = createHover(info, target);
    if (!hover) {
      this.diagnostic('Footnote hover unavailable: native popover cleanup is unavailable.');
      return;
    }
    const { popover, close } = hover;
    this.popovers.set(popover, close);
    popover.register(() => this.popovers.delete(popover));
    popover.load();
    const root = popover.hoverEl.createDiv({
      cls: 'markdown-rendered extended-markdown-footnote-preview',
    });
    void (async () => {
      const rendered = await this.render(document, reference, root, file.path, popover);
      if (!rendered || this.disposed || view.state.doc !== doc || !this.popovers.has(popover))
        close();
    })().catch((error) => {
      close();
      this.diagnostic(`Footnote preview: ${String(error)}`);
    });
  }
  /** Show the text of one footnote, and of the footnotes inside it, in `root`. */
  async render(
    document: DocumentModel,
    reference: Span,
    root: HTMLElement,
    path: string,
    component: Component,
  ): Promise<boolean> {
    const projection = projectDocument(document, reference.from, reference.to, true)!,
      local = this.documents.analyze(projection.source);
    await this.reading.renderContent(
      root,
      projection.source,
      new RenderBinding(document, local, projection, projection.range),
      path,
      component,
    );
    const section = root.querySelector('.footnotes'),
      first = section?.querySelector('li');
    if (!section || !first) return false;
    section.querySelectorAll('a.footnote-backref').forEach((el) => el.remove());
    const body = root.ownerDocument.createElement('div');
    body.className = 'extended-markdown-footnote-content';
    for (const name of ['id', 'data-footnote-id']) {
      const value = first.getAttribute(name);
      if (value) body.setAttribute(name, value);
    }
    body.append(...first.childNodes);
    first.remove();
    const styles = [...root.querySelectorAll(':scope>style[data-extended-markdown-styles]')];
    root.replaceChildren(body, ...styles);
    if (section.querySelector('li')) root.append(section);
    return true;
  }
  clear() {
    for (const close of this.popovers.values()) close();
  }
  dispose() {
    this.disposed = true;
    this.clear();
  }
}
