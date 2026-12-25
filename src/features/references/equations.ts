import { editorLivePreviewField } from 'obsidian';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import type { NumberingRegistry } from '../../core/registry';
import type { DocumentModel } from '../../core/types';
import { editorAnalysis } from '../../view/analysis';
import { PresentationPatch } from '../../view/patch';
import { referenceLabel, targetName, theoremKinds } from '../../document/references';

/** Obsidian draws equations and callouts in the editor. Add their numbers to its elements. */
export function equationEditor(host: {
  analyze(source: string): DocumentModel;
  registry: NumberingRegistry;
}) {
  const analysis = editorAnalysis(host);
  return ViewPlugin.fromClass(
    class {
      private active = true;
      private observer: MutationObserver;
      private numbers = new Map<HTMLElement, { number: HTMLElement; patch: PresentationPatch }>();
      constructor(readonly view: EditorView) {
        this.observer = new view.dom.ownerDocument.defaultView!.MutationObserver((records) => {
          if (
            records.some(({ target }) =>
              (target as Element).matches?.('.math, .cm-callout, .cm-callout *'),
            )
          )
            this.update();
        });
        this.observer.observe(view.contentDOM, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['class'],
        });
        this.update();
      }
      update() {
        const { view } = this;
        view.requestMeasure({
          key: this,
          read: () => {
            const doc = view.state.field(analysis.field, false)?.document;
            if (!this.active || !doc || !view.state.field(editorLivePreviewField, false)) return [];
            const marks = doc.markup.filter((mark) => mark.editorEquation);
            const theorems = [...(doc.targets?.values() ?? [])].filter(
              ({ kind }) => kind in theoremKinds,
            );
            if (!marks.length && !theorems.length) return [];
            const callouts = [
              ...view.contentDOM.querySelectorAll<HTMLElement>('.cm-callout'),
            ].flatMap((callout) => {
              const element = callout.querySelector<HTMLElement>('.callout-title-inner');
              const offset = view.posAtDOM(callout);
              const target = theorems.find((entry) => entry.target === offset);
              if (!target || !element) return [];
              // Without a title, Obsidian shows the callout type.
              const titled = /\[![^\]]*\][+-]?[ \t]*\S/.test(view.state.doc.lineAt(offset).text);
              return [
                {
                  element,
                  id: target.id,
                  title: titled ? ('kept' as const) : ('replaced' as const),
                  text: targetName(target.id, doc, host.registry) + (titled ? ': ' : ''),
                },
              ];
            });
            const equations = [
              ...view.contentDOM.querySelectorAll<HTMLElement>('.math-block.cm-embed-block'),
            ].flatMap((element) => {
              if (element.parentElement?.closest('.extended-markdown-block-preview')) return [];
              const offset = view.posAtDOM(element);
              const mark = marks.find(({ from, to }) => offset >= from && offset < to);
              const target = mark && doc.targets?.get(mark.editorEquation!);
              if (!target) return [];
              const system = target.context.system;
              return [
                {
                  element,
                  id: target.id,
                  title: undefined,
                  text:
                    '(' +
                    referenceLabel(target, (value) => host.registry.format(value, system).text) +
                    ')',
                },
              ];
            });
            return [...callouts, ...equations];
          },
          write: (entries) => {
            const seen = new Set(entries.map(({ element }) => element));
            for (const [element, value] of this.numbers) {
              if (seen.has(element)) continue;
              value.patch.restore();
              this.numbers.delete(element);
            }
            for (const { element, id, title, text } of entries) {
              let entry = this.numbers.get(element);
              if (!entry) {
                const number = element.ownerDocument.createElement('span');
                const patch = new PresentationPatch();
                if (title) {
                  element.prepend(number);
                } else {
                  number.className = 'extended-markdown-equation-number';
                  patch.attribute(element, 'data-extended-markdown-equation-number', 'true');
                  element.append(number);
                }
                patch.inserted(number);
                this.numbers.set(element, (entry = { number, patch }));
              }
              if (title === 'replaced')
                for (const node of element.childNodes)
                  if (node.nodeType === 3 && node.nodeValue) entry.patch.text(node as Text, '');
              if (element.dataset.extendedMarkdownReferenceTarget !== id)
                entry.patch.attribute(element, 'data-extended-markdown-reference-target', id);
              if (entry.number.textContent !== text) entry.number.textContent = text;
              if (entry.number.parentElement !== element)
                element[title ? 'prepend' : 'append'](entry.number);
            }
          },
        });
      }
      destroy() {
        this.active = false;
        this.observer.disconnect();
        for (const { patch } of this.numbers.values()) patch.restore();
        this.numbers.clear();
      }
    },
  );
}
