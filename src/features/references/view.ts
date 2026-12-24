import type { ViewFeature } from '../../view/feature';
import { registerRename } from '../../view/rename';
import { equationEditor } from './equations';
import { presentReferences } from './reading';
import { crossReferenceAt, renameCrossReference } from './rename-text';

export const referencesView: ViewFeature = {
  name: 'references',
  present: presentReferences,
  editor: equationEditor,
  load: (host) =>
    registerRename(host, host.tryAnalyze, () => host.ready, {
      id: 'rename-cross-reference',
      title: 'Rename cross-reference',
      label: 'Cross-reference ID',
      signal: ':',
      at: crossReferenceAt,
      rename: renameCrossReference,
    }),
};
