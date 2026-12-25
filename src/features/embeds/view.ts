import type { ViewFeature } from '../../view/feature';
import { editorProperties, readingProperties } from './properties';
import { suggestProperties } from './suggest';

export const embedsView: ViewFeature = {
  name: 'embeds',
  editor: editorProperties,
  load: (host) => {
    readingProperties(host);
    suggestProperties(host);
  },
};
