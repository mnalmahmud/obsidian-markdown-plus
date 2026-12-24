import type { ViewFeature } from '../../view/feature';
import { registerFootnoteActions } from './actions';
import { installFootnoteExtraction } from './note-composer';
import { footnoteHoverSource } from './previews';

export const footnotesView: ViewFeature = {
  name: 'footnotes',
  load: (host) => {
    const enabled = () => host.ready;
    registerFootnoteActions(host, host.tryAnalyze, enabled);
    installFootnoteExtraction(host, host.tryAnalyze, enabled);
    host.registerHoverLinkSource(footnoteHoverSource, {
      display: host.manifest.name,
      defaultMod: false,
    });
  },
};
