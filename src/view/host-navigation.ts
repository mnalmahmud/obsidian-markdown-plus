import { dataProperty, replaceMethod } from '../core/hooks';
import type { NavigationRequest } from './navigation';
import type { EditorView } from '@codemirror/view';
import {
  Keymap,
  MarkdownView,
  TFile,
  editorInfoField,
  resolveSubpath,
  type App,
  type CachedMetadata,
} from 'obsidian';
import type { DocumentModel } from '../core/types';

function nativeSubpath(
  cache: CachedMetadata,
  document: DocumentModel,
  offset: number,
  requireUniqueHeading = false,
) {
  const line = document.lineOffsets.findLastIndex((start) => start <= offset);
  if (line < 0) return;
  const from = document.lineOffsets[line];
  const block = Object.entries(document.anchors.blocks).find(([, span]) => span.from === from);
  const heading = !document.source.slice(from, offset).trim()
    ? document.anchors.headings.find((entry) => entry.from === from)?.heading
    : undefined;
  const unique =
    !requireUniqueHeading ||
    document.anchors.headings.filter((entry) => entry.heading === heading).length === 1;
  const subpath = block ? '#^' + block[0] : heading && unique ? '#' + heading : undefined;
  // The saved metadata may describe an older edit or resolve a duplicate to another line.
  return subpath && resolveSubpath(cache, subpath)?.start.line === line ? subpath : undefined;
}

function nativeLink(
  app: App,
  root: HTMLElement,
  document: DocumentModel,
  path: string,
  offset: number,
  report: (message: string) => void,
) {
  if (root.closest('.internal-embed,.print')) return;
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) return;
  const cache = app.metadataCache.getFileCache(file);
  const subpath = cache && nativeSubpath(cache, document, offset, true);
  if (!subpath) return;
  const leaf = app.workspace
    .getLeavesOfType('markdown')
    .find(
      ({ view }) =>
        view instanceof MarkdownView && view.file === file && view.containerEl.contains(root),
    );
  if (!leaf) return;
  return {
    subpath,
    open: (event: MouseEvent) => {
      app.workspace.setActiveLeaf(leaf);
      void app.workspace
        .openLinkText(subpath, path, Keymap.isModEvent(event))
        .catch((error) => report(`Navigation: ${String(error)}`));
    },
  };
}

/** Validate the current native target when the mounted link is activated. */
export function navigateNativeLink(
  app: App,
  root: HTMLElement,
  document: DocumentModel,
  path: string,
  offset: number,
  event: MouseEvent,
  report: (message: string) => void,
): boolean {
  const link = nativeLink(app, root, document, path, offset, report);
  if (!link) return false;
  link.open(event);
  return true;
}

export function editorReference(
  view: EditorView,
  document: DocumentModel,
  offset: number,
  report: (message: string) => void,
) {
  const info = view.state.field(editorInfoField, false);
  if (!info?.file) return;
  const path = info.file.path;
  const link = nativeLink(info.app, view.dom, document, path, offset, report);
  if (!link) return;
  return {
    open: link.open,
    preview(event: MouseEvent, target: HTMLElement) {
      info.app.workspace.trigger('hover-link', {
        event,
        source: 'editor',
        hoverParent: info,
        targetEl: target,
        linktext: link.subpath,
        sourcePath: path,
      });
    },
  };
}

/** Let native view state mount a source location that Reading View has virtualized. */
export function navigateSource(
  app: App,
  root: HTMLElement,
  path: string,
  document: DocumentModel,
  offset: number,
  report: (message: string) => void,
): boolean {
  const leaf = app.workspace
    .getLeavesOfType('markdown')
    .find(({ view }) => view instanceof MarkdownView && view.containerEl.contains(root));
  if (!leaf) return false;
  const line = Math.max(
    0,
    document.lineOffsets.findLastIndex((start) => start <= offset),
  );
  const state: { line: number; subpath?: string } = { line };
  const file = app.vault.getAbstractFileByPath(path);
  if (file instanceof TFile && !root.closest('.internal-embed')) {
    const cache = app.metadataCache.getFileCache(file);
    const subpath = cache && nativeSubpath(cache, document, document.lineOffsets[line]);
    if (subpath) state.subpath = subpath;
  }
  if ((leaf.view as MarkdownView).file?.path === path) leaf.view.setEphemeralState(state);
  else {
    if (!(file instanceof TFile)) return false;
    void leaf
      .openFile(file, { eState: state })
      .catch((error) => report(`Navigation: ${String(error)}`));
  }
  return true;
}

/** Observe the documented navigation entry point; retain native behavior and ownership. */
export function observeViewNavigation(
  notify: (owner: HTMLElement, request: NavigationRequest) => void,
  report: (error: unknown) => void,
) {
  const prototype = MarkdownView.prototype,
    original = dataProperty(prototype, 'setEphemeralState') as MarkdownView['setEphemeralState'];
  let active = true;
  const dispose = replaceMethod(
    prototype,
    'setEphemeralState',
    function (this: MarkdownView, state: unknown) {
      try {
        if (active && state && typeof state === 'object') {
          const input = state as { line?: unknown; subpath?: unknown };
          const resolved =
            input.subpath && typeof input.subpath === 'object'
              ? (input.subpath as { start?: { line?: unknown }; current?: { heading?: unknown } })
              : undefined;
          const line =
            typeof input.line === 'number'
              ? input.line
              : typeof resolved?.start?.line === 'number'
                ? resolved.start.line
                : undefined;
          const subpath =
            typeof input.subpath === 'string'
              ? input.subpath
              : typeof resolved?.current?.heading === 'string'
                ? resolved.current.heading
                : undefined;
          const request = { line, subpath, path: this.file?.path };
          if (line !== undefined || subpath !== undefined) {
            notify(this.containerEl, request);
          }
        }
      } catch (error) {
        report(error);
      }
      return original.call(this, state);
    },
  );
  return () => {
    active = false;
    dispose();
  };
}
