import type { ViewFeature } from '../../view/feature';
import { ownElements } from '../../view/navigation';
import { nativeTableCells } from './cells';
import { tableHeaders, widthClasses } from './reading';

export const tablesView: ViewFeature = {
  name: 'tables',
  present: ({ root, patch }) => {
    tableHeaders(root, patch);
    for (const table of ownElements(root, 'table'))
      for (const [name, on] of Object.entries(widthClasses(table)))
        if (on) patch.attribute(table, 'class', `${table.className} ${name}`.trim());
  },
  editor: nativeTableCells,
};
