import type { ViewFeature } from '../../view/feature';
import { registerFootnoteActions } from './actions';
import { marginEditor, presentMarginNotes, reserveMargins } from './margin-view';
import { footnoteHoverSource } from './previews';

export const footnotesView: ViewFeature = {
  name: 'footnotes',
  present: presentMarginNotes,
  editor: marginEditor,
  load: (host) => {
    reserveMargins(host);
    registerFootnoteActions(host, host.tryAnalyze, () => host.ready);
    host.registerHoverLinkSource(footnoteHoverSource, {
      display: host.manifest.name,
      defaultMod: false,
    });
  },
};
