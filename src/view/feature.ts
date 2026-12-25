import type { Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { Component, Plugin } from 'obsidian';
import type { NumberingRegistry } from '../core/registry';
import type { BlockPlan, DocumentModel, Span } from '../core/types';
import type { RenderBinding } from '../document/binding';
import type { CitationResult } from '../document/citations';
import type { DocumentService } from '../document/service';
import type { BindGeneratedLink, ViewNavigation } from './navigation';
import type { PresentationPatch } from './patch';
import type { VaultDocuments } from './source';

/** A workspace event: numbers in a note changed because of an edit in the note it continues. */
export const numbersChanged = 'markdown-plus:numbers-changed' as 'layout-change';

/** One rendered part of a note, in Reading View, an embed, a preview or a PDF. */
export interface ReadingContext {
  readonly root: HTMLElement;
  readonly binding: RenderBinding;
  readonly registry: NumberingRegistry;
  /** Every change to the page goes through this, so that it can be undone. */
  readonly patch: PresentationPatch;
  /** Keeps generated ids apart when the same note is shown twice. */
  readonly scope: string;
  readonly linkTarget: BindGeneratedLink;
  readonly sourcePath?: string;
  readonly navigation?: ViewNavigation;
}
/** What the plugin offers to its features. */
export interface FeatureHost extends Plugin {
  readonly settings: { readonly callouts: string; readonly macros: string };
  readonly registry: NumberingRegistry;
  readonly documents: DocumentService;
  readonly vault: VaultDocuments;
  readonly citations: {
    prepare(
      source: string,
    ): Promise<{ items: readonly { id: unknown; title?: unknown }[] } | undefined>;
  };
  /** False while the plugin unloads or when Obsidian's parser is unavailable. */
  readonly ready: boolean;
  analyze(source: string): DocumentModel;
  /** Like `analyze`, but reports an error and returns nothing. */
  tryAnalyze: (source: string) => DocumentModel | undefined;
  reportAnalysisError(error: unknown): void;
  formatCitations(document: DocumentModel): CitationResult | undefined;
  renderBlock(
    view: EditorView,
    root: HTMLElement,
    markup: BlockPlan,
    document: DocumentModel,
    component: Component,
    events?: HTMLElement,
  ): Promise<void>;
  /** Returns false when Obsidian did not produce the footnote. */
  renderFootnote(
    document: DocumentModel,
    reference: Span,
    root: HTMLElement,
    path: string,
    component: Component,
  ): Promise<boolean>;
  reportBlockError(error: unknown): void;
}
/** What a feature shows. Its syntax is described separately, because that also runs in the worker. */
export interface ViewFeature {
  readonly name: string;
  /** Works without Obsidian's parser. */
  readonly standalone?: boolean;
  present?(context: ReadingContext): void;
  editor?(host: FeatureHost): Extension;
  /** Commands, menus and other connections to Obsidian. */
  load?(host: FeatureHost): void;
}
