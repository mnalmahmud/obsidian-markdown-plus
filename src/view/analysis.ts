import {
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Text,
} from '@codemirror/state';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';
import { intersects } from '../core/positions';
import type { DocumentModel, Span } from '../core/types';

export const refreshMarkdownPlus = StateEffect.define<null>();

/** Whether the editor shows Live Preview, and not the plain source. */
export const isLive = (state: EditorState) => state.field(editorLivePreviewField, false) === true;

/** Whether a cursor or selection touches this text, so that the editor shows its source. */
export const selected = (state: EditorState, span: Span) =>
  state.selection.ranges.some((range) => intersects(range, span));

interface Host {
  analyze(source: string): DocumentModel;
  analyzeAsync?(source: string): Promise<DocumentModel>;
  retainAnalysis?(document: DocumentModel): () => void;
  reportAnalysisError?(error: unknown): void;
}
interface Analysis {
  source: Text;
  revision: number;
  document?: DocumentModel;
  composing: boolean;
}
const instances = new WeakMap<Host, ReturnType<typeof createAnalysis>>();

/** One source snapshot, composition state and pending analysis per editor. */
export function editorAnalysis(host: Host) {
  let instance = instances.get(host);
  if (!instance) {
    instance = createAnalysis(host);
    instances.set(host, instance);
  }
  return instance;
}
function createAnalysis(host: Host) {
  const ready = StateEffect.define<{ source: Text; revision: number; document: DocumentModel }>();
  const composition = StateEffect.define<boolean>();
  const field = StateField.define<Analysis>({
    create(state) {
      return {
        source: state.doc,
        revision: 0,
        composing: false,
        document: host.analyzeAsync ? undefined : host.analyze(state.doc.toString()),
      };
    },
    update(previous, tr) {
      const changed = tr.docChanged || tr.effects.some((effect) => effect.is(refreshMarkdownPlus));
      let value = changed
        ? {
            ...previous,
            source: tr.newDoc,
            revision: previous.revision + 1,
            document: host.analyzeAsync ? undefined : host.analyze(tr.newDoc.toString()),
          }
        : previous;
      if (!changed && isLive(tr.startState) !== isLive(tr.state)) value = { ...value };
      for (const effect of tr.effects) {
        if (effect.is(composition)) value = { ...value, composing: effect.value };
        if (
          effect.is(ready) &&
          effect.value.source === value.source &&
          effect.value.revision === value.revision
        )
          value = { ...value, document: effect.value.document };
      }
      return value;
    },
  });
  const tracker = ViewPlugin.fromClass(
    class {
      private active = true;
      private queued = false;
      private pending = false;
      private attempted = -1;
      private held?: DocumentModel;
      private release?: () => void;
      constructor(readonly view: EditorView) {
        this.schedule();
      }
      update() {
        this.schedule();
      }
      schedule() {
        if (this.queued) return;
        this.queued = true;
        queueMicrotask(() => {
          this.queued = false;
          if (!this.active) return;
          const value = this.view.state.field(field);
          if (value.document !== this.held) {
            this.release?.();
            this.held = value.document;
            this.release = value.document && host.retainAnalysis?.(value.document);
          }
          if (value.composing !== this.view.composing) {
            this.view.dispatch({ effects: composition.of(this.view.composing) });
            return;
          }
          if (
            !host.analyzeAsync ||
            value.document ||
            value.composing ||
            this.pending ||
            this.attempted === value.revision ||
            !isLive(this.view.state)
          )
            return;
          this.pending = true;
          this.attempted = value.revision;
          void host
            .analyzeAsync(value.source.toString())
            .then((document) => {
              if (this.active && this.view.state.field(field, false))
                this.view.dispatch({ effects: ready.of({ ...value, document }) });
            })
            .catch((error: unknown) => {
              if ((error as Error | undefined)?.name !== 'AbortError')
                host.reportAnalysisError?.(error);
            })
            .finally(() => {
              this.pending = false;
              if (this.active) this.schedule();
            });
        });
      }
      destroy() {
        this.active = false;
        this.release?.();
      }
    },
    {
      eventHandlers: {
        compositionstart() {
          this.view.dispatch({ effects: composition.of(true) });
        },
        compositionend() {
          this.schedule();
        },
      },
    },
  );
  return {
    field,
    current(state: EditorState) {
      return state.field(field, false)?.document;
    },
    /** The note as Live Preview shows it. */
    live(state: EditorState) {
      return isLive(state) ? state.field(field).document : undefined;
    },
    extension: [field, tracker] as Extension,
  };
}
