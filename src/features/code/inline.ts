import { editorLivePreviewField, loadPrism } from 'obsidian';
import type { Range } from '@codemirror/state';
import {
  Decoration,
  ViewPlugin,
  type DecorationSet,
  type EditorView,
  type ViewUpdate,
} from '@codemirror/view';
import type { DocumentModel } from '../../core/types';
import { editorAnalysis } from '../../view/analysis';

interface Token {
  type: string;
  alias?: string | string[];
  content: string | Token | (string | Token)[];
  length: number;
}
interface Prism {
  languages: Record<string, unknown>;
  tokenize(text: string, grammar: unknown): (string | Token)[];
}
let prism: Prism | undefined;

/** The colors of `` `code`{.js} `` in the editor. Obsidian colors it in Reading View. */
export function inlineLanguages(host: { analyze(source: string): DocumentModel }) {
  const analysis = editorAnalysis(host);
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      private active = true;
      constructor(readonly view: EditorView) {
        this.decorations = this.build();
      }
      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.transactions.length ||
          update.state.field(analysis.field) !== update.startState.field(analysis.field)
        )
          this.decorations = this.build();
      }
      destroy() {
        this.active = false;
      }
      private build() {
        const { state, visibleRanges } = this.view,
          output: Range<Decoration>[] = [];
        if (!state.field(editorLivePreviewField, false)) return Decoration.none;
        for (const { from, to, attributes } of state.field(analysis.field).document?.markup ?? []) {
          const language = attributes.className?.split(/\s+/)[0];
          if (!language || !visibleRanges.some((range) => range.from <= to && range.to >= from))
            continue;
          const code = /^(`+)([^`][^]*?)\1/.exec(state.sliceDoc(from, to));
          if (!code) continue;
          if (!prism) {
            void loadPrism().then((loaded: Prism) => {
              prism = loaded;
              // An empty change makes the editor build this again.
              if (this.active) this.view.dispatch({});
            });
            break;
          }
          if (!Object.hasOwn(prism.languages, language)) continue;
          const color = (tokens: Token['content'], at: number) => {
            for (const token of [tokens].flat()) {
              if (typeof token !== 'string') {
                const name = ['token', token.type, token.alias ?? []].flat().join(' ');
                output.push(Decoration.mark({ class: name }).range(at, at + token.length));
                color(token.content, at);
              }
              at += token.length;
            }
          };
          color(prism.tokenize(code[2], prism.languages[language]), from + code[1].length);
        }
        return Decoration.set(output, true);
      }
    },
    { decorations: (value) => value.decorations },
  );
}
