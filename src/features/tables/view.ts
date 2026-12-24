import type { ViewFeature } from '../../view/feature';
import { nativeTableCells } from './cells';
import { tableHeaders } from './reading';

export const tablesView: ViewFeature = {
  name: 'tables',
  present: ({ root, patch }) => tableHeaders(root, patch),
  editor: nativeTableCells,
};
