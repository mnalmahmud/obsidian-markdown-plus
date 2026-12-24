import { editorLivePreviewField } from 'obsidian';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import type { NumberingRegistry } from '../../core/registry';
import type { DocumentModel } from '../../core/types';
import { editorAnalysis } from '../../rendering/analysis';
import { PresentationPatch } from '../../rendering/patch';
import { referenceLabel } from './format';

export function equationEditor(host: {
  analyze(source: string): DocumentModel;
  registry: NumberingRegistry;
  settings: { features: { localization: boolean } };
}) {
  const analysis = editorAnalysis(host);
  return ViewPlugin.fromClass(
    class {
      private active = true;
      private observer: MutationObserver;
      private numbers = new Map<HTMLElement, { number: HTMLElement; patch: PresentationPatch }>();
      constructor(readonly view: EditorView) {
        this.observer = new view.dom.ownerDocument.defaultView!.MutationObserver((records) => {
          if (records.some(({ target }) => (target as Element).matches?.('.math'))) this.update();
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
            if (!marks.length) return [];
            return [
              ...view.contentDOM.querySelectorAll<HTMLElement>('.math-block.cm-embed-block'),
            ].flatMap((element) => {
              if (element.parentElement?.closest('.extended-markdown-block-preview')) return [];
              const offset = view.posAtDOM(element);
              const mark = marks.find(({ from, to }) => offset >= from && offset < to);
              const target = mark && doc.targets?.get(mark.editorEquation!);
              if (!target) return [];
              const system = host.settings.features.localization ? target.context.system : 'latn';
              return [
                {
                  element,
                  id: target.id,
                  text:
                    '(' +
                    referenceLabel(target, (value) => host.registry.format(value, system).text) +
                    ')',
                },
              ];
            });
          },
          write: (entries) => {
            const seen = new Set(entries.map(({ element }) => element));
            for (const [element, value] of this.numbers) {
              if (seen.has(element)) continue;
              value.patch.restore();
              this.numbers.delete(element);
            }
            for (const { element, id, text } of entries) {
              let entry = this.numbers.get(element);
              if (!entry) {
                const number = element.ownerDocument.createElement('span');
                number.className = 'extended-markdown-equation-number';
                const patch = new PresentationPatch();
                patch.attribute(element, 'data-extended-markdown-equation-number', 'true');
                element.append(number);
                patch.inserted(number);
                this.numbers.set(element, (entry = { number, patch }));
              }
              if (element.dataset.extendedMarkdownReferenceTarget !== id)
                entry.patch.attribute(element, 'data-extended-markdown-reference-target', id);
              if (entry.number.textContent !== text) entry.number.textContent = text;
              if (entry.number.parentElement !== element) element.append(entry.number);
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
