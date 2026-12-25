import type { App } from 'obsidian';
import type { ReadingContext, ViewFeature } from '../../view/feature';
import { listEditing } from './editing';

/** Example numbers and links to them. Other list numbers are shared with footnotes and contents. */
function presentExamples({ root, binding, registry, patch, scope, linkTarget }: ReadingContext) {
  const embed = root.closest('.internal-embed'),
    document = binding.document;
  const exampleId = (name: string) =>
    'markdown-plus-example-' + encodeURIComponent(scope) + '-' + encodeURIComponent(name);
  for (const item of root.querySelectorAll<HTMLElement>('[data-markdown-plus-example-label][id]')) {
    const name = item.dataset.markdownPlusExampleLabel!;
    if (
      item.closest('.internal-embed') === embed &&
      item.dataset.markdownPlusKey &&
      item.id === 'markdown-plus-example-' + encodeURIComponent(name)
    )
      patch.attribute(item, 'id', exampleId(name));
  }
  for (const reference of root.querySelectorAll<HTMLElement>(
    '[data-markdown-plus-example-reference]',
  )) {
    if (
      reference.closest('.internal-embed') !== embed ||
      reference.dataset.markdownPlusDocument !== binding.native.key
    )
      continue;
    const name = reference.dataset.markdownPlusExampleReference!,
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
