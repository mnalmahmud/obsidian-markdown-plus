import type { NativeNode } from '../../core/syntax';
import { advancePoint, type SourcePoint } from '../../core/positions';
import { parseAttributeList, safeAttributes } from '../attributes/parse';

export interface TableBoundary {
  kind: 'tbody' | 'tfoot';
  source: string;
  position: { start: SourcePoint; end: SourcePoint };
}
/** A section boundary is an explicit IAL outside cells, not a special table mode. */
export function tableBoundary(line: string, point: SourcePoint): TableBoundary | undefined {
  if (!/^ {0,3}\{/.test(line)) return;
  const list = parseAttributeList(line.trim());
  if (!list || list.definition || list.ignored.length || !safeAttributes(list.attributes, true))
    return;
  const kinds = (list.attributes.class?.split(/\s+/) ?? []).filter(
    (name) => name === 'tbody' || name === 'tfoot',
  );
  if (kinds.length !== 1) return;
  return {
    kind: kinds[0] as TableBoundary['kind'],
    source: line.trim(),
    position: { start: point, end: advancePoint(point, line) },
  };
}
export type TableGroup = 'thead' | 'tbody' | 'tfoot';
/** All table adapters share grouping, validation, attributes and footer ordering. */
export function tableGroups(
  rows: NativeNode[],
  kinds: TableGroup[],
  boundaries: readonly TableBoundary[] = [],
): NativeNode[] | undefined {
  const groups: NativeNode[] = [];
  let at = 0,
    footer = false;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    let boundary: TableBoundary | undefined;
    while (
      at < boundaries.length &&
      boundaries[at].position.start.line < row.position!.start.line
    ) {
      if (boundary) return;
      boundary = boundaries[at++];
    }
    if (
      boundary &&
      (kinds[index] === 'thead' ||
        footer ||
        (kinds[index] === 'tfoot' && boundary.kind === 'tbody'))
    )
      return;
    if (boundary?.kind === 'tfoot' || kinds[index] === 'tfoot') footer = true;
    const kind: TableGroup = footer ? 'tfoot' : kinds[index];
    let group = groups.at(-1);
    if (!group || group.data?.hName !== kind || boundary) {
      group = { type: 'paragraph', content: 'blocks', data: { hName: kind }, children: [] };
      if (boundary) {
        group.attributeSources = [boundary.source];
        group.position = { start: boundary.position.start, end: row.position!.end };
        group.presentation = {
          feature: 'tableSections',
          attributes: {},
          hidden: [boundary.position],
        };
      }
      groups.push(group);
    }
    group.children!.push(row);
    if (group.position) group.position.end = row.position!.end;
  }
  return at === boundaries.length ? groups : undefined;
}
