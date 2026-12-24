import type { SyntaxFeature } from '../../document/feature';
import { exampleList, exampleReference, resolveExamples } from './examples';
import { withFancyLists } from './fancy';

export const lists: SyntaxFeature = {
  name: 'lists',
  blocks: { extendedExampleList: { tokenize: exampleList } },
  wraps: [['list', withFancyLists]],
  inlines: { extendedExampleReference: exampleReference },
  resolve: resolveExamples,
};
