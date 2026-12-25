import type { ViewFeature } from '../view/feature';
import { attributesView } from './attributes/view';
import { calloutsView } from './callouts/view';
import { containersView } from './containers/view';
import { embedsView } from './embeds/view';
import { footnotesView } from './footnotes/view';
import { referencesView } from './references/view';
import { tablesView } from './tables/view';
import { headingsView } from './headings/view';
import { contentsView } from './contents/view';
import { listsView } from './lists/view';
import { citationsView } from './citations/view';
import { codeView } from './code/view';
import { completionView } from './completion/view';
import { revisionsView } from './revisions/view';
import { imagesView } from './images/view';
import { menuView } from './menu/view';
import { propertiesView } from './properties/view';

/**
 * Everything the features show and connect to Obsidian. This is separate from the syntax list,
 * because the worker cannot load Obsidian's interface. In the editor, earlier features win.
 */
export const viewFeatures: readonly ViewFeature[] = [
  attributesView,
  calloutsView,
  containersView,
  embedsView,
  footnotesView,
  referencesView,
  tablesView,
  headingsView,
  contentsView,
  listsView,
  citationsView,
  codeView,
  completionView,
  revisionsView,
  imagesView,
  propertiesView,
  menuView,
];
