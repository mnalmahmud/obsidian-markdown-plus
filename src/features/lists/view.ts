import type { App } from 'obsidian';
import type { ReadingContext, ViewFeature } from '../../view/feature';
import { listEditing } from './editing';

/** Example numbers and links to them. Other list numbers are shared with footnotes and contents. */
function presentExamples({ root, binding, registry, patch, scope, linkTarget }: ReadingContext) {
  const embed = root.closest('.internal-embed'),
    document = binding.document;
  const exampleId = (name: string) =>
    'extended-markdown-example-' + encodeURIComponent(scope) + '-' + encodeURIComponent(name);
  for (const item of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-example-label][id]',
  )) {
    const name = item.dataset.extendedMarkdownExampleLabel!;
    if (
      item.closest('.internal-embed') === embed &&
      item.dataset.extendedMarkdownKey &&
      item.id === 'extended-markdown-example-' + encodeURIComponent(name)
    )
      patch.attribute(item, 'id', exampleId(name));
  }
  for (const reference of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-example-reference]',
  )) {
    if (
      reference.closest('.internal-embed') !== embed ||
      reference.dataset.extendedMarkdownDocument !== binding.native.key
    )
      continue;
    const name = reference.dataset.extendedMarkdownExampleReference!,
      example = document.examples.get(name);
    if (!example) continue;
    const text = reference.firstChild;
    if (text?.nodeType === 3)
      patch.text(
        text as Text,
        `(${registry.format(example.ordinal, example.context.system).text})`,
      );
    linkTarget(reference, exampleId(name), example.target);
  }
}
const smartLists = (app: App) =>
  (app.vault as { getConfig?(key: string): unknown }).getConfig?.('smartIndentList') === true;

export const listsView: ViewFeature = {
  name: 'lists',
  present: presentExamples,
  editor: (host) => listEditing(host, () => smartLists(host.app)),
};
