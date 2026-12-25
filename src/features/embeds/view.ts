import type { FeatureHost, ViewFeature } from '../../view/feature';
import { followProperties, followRenames } from './renames';
import { suggestValues } from './suggest';
import { Tables } from './tables';
import { editorValues, readingValues } from './values';

const shared = new WeakMap<FeatureHost, Tables>();
function tables(host: FeatureHost): Tables {
  let value = shared.get(host);
  if (!value) shared.set(host, (value = host.addChild(new Tables(host))));
  return value;
}

export const embedsView: ViewFeature = {
  name: 'embeds',
  editor: (host) => [editorValues(host, tables(host)), followRenames(host, tables(host))],
  load: (host) => {
    readingValues(host, tables(host));
    suggestValues(host, tables(host));
    followProperties(host);
  },
};
