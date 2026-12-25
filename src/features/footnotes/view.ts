import type { ViewFeature } from '../../view/feature';
import { registerFootnoteActions } from './actions';
import { footnoteHoverSource } from './previews';

export const footnotesView: ViewFeature = {
  name: 'footnotes',
  load: (host) => {
    registerFootnoteActions(host, host.tryAnalyze, () => host.ready);
    host.registerHoverLinkSource(footnoteHoverSource, {
      display: host.manifest.name,
      defaultMod: false,
    });
  },
};
