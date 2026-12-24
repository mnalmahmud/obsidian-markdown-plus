import {
  ChangeSet,
  EditorState,
  Prec,
  type ChangeSpec,
  type Extension,
  type Transaction,
} from '@codemirror/state';
import { foldEffect, foldedRanges } from '@codemirror/language';
import { keymap } from '@codemirror/view';
import type { DocumentModel, ListConvention, ListItem } from '../../core/types';
import type { NumberingRegistry } from '../../core/registry';
import { listLabel } from '../../document/lists';
import { editorAnalysis } from '../../view/analysis';
import { carryListBody } from './indent';

const extendedMarker =
  /^[> \t]*(?:\((?:\d*@[\p{L}\p{N}_-]*|\d+|#|[A-Za-z]|[ivxlcdmIVXLCDM]{2,})\)|(?:#|[A-Za-z]|[ivxlcdmIVXLCDM]{2,})[.)])(?=\s|$)/u;

function numberedMarker(ordinal: number, convention: ListConvention, registry: NumberingRegistry) {
  if (
    (convention.style.endsWith('roman') && ordinal > 3999) ||
    (convention.style.endsWith('alpha') && ordinal > 26)
  )
    return convention.prefix + '#' + convention.suffix.trimEnd();
  return listLabel(ordinal, convention, registry, 'latn');
}

/** Extend a native single-line swap to adjacent siblings, including their continuation blocks. */
function moveListItem(tr: Transaction, model: DocumentModel, registry: NumberingRegistry) {
  const state = tr.startState;
  if (state.selection.ranges.length !== 1 || !state.selection.main.empty || !tr.selection)
    return tr;
  const line = state.doc.lineAt(state.selection.main.head);
  const next = tr.newDoc.lineAt(tr.selection.main.head);
  const step = next.number - line.number;
  if (Math.abs(step) !== 1 || next.text !== line.text) return tr;
  const adjacent = state.doc.line(next.number);
  const first = step > 0 ? line : adjacent;
  const last = step > 0 ? adjacent : line;
  if (
    !state
      .changes({ from: first.from, to: last.to, insert: last.text + '\n' + first.text })
      .apply(state.doc)
      .eq(tr.newDoc)
  )
    return tr;

  const entry = [...model.indexes.items.values()].find(({ item }) => item.line === line.number - 1);
  if (!entry?.list.numbering) return tr;
  const { item, list } = entry;
  const sibling = list.items[list.items.indexOf(item) + step];
  if (!sibling) {
    return state.doc.lineAt(Math.max(item.from, item.to - 1)).number > line.number
      ? { changes: [] }
      : tr;
  }
  const a = step > 0 ? item : sibling;
  const b = step > 0 ? sibling : item;
  const begin = (part: ListItem) => state.doc.line(part.line + 1).from;
  const end = (part: ListItem) => state.doc.lineAt(Math.max(part.from, part.to - 1)).to;
  const start = begin(a),
    split = begin(b),
    endA = end(a),
    endB = end(b);
  if (endA >= split || !/^\s*$/.test(model.source.slice(endA, split).replaceAll('>', '')))
    return tr;
  const relocated = (part: ListItem, ordinal: number) => {
    const raw = model.source.slice(part.marker.from, part.marker.to);
    const marker = /[#@]/.test(raw) ? raw : numberedMarker(ordinal, list.numbering!, registry);
    return {
      text:
        model.source.slice(begin(part), part.marker.from) +
        marker +
        model.source.slice(part.marker.to, end(part)),
      cursor:
        state.selection.main.head -
        begin(part) +
        (state.selection.main.head >= part.marker.to ? marker.length - raw.length : 0),
    };
  };
  const left = relocated(b, a.ordinal),
    right = relocated(a, b.ordinal);
  const gap = model.source.slice(endA, split);
  const destination =
    step > 0 ? start + left.text.length + gap.length + right.cursor : start + left.cursor;
  const changes = state.changes({ from: start, to: endB, insert: left.text + gap + right.text });
  const effects: ReturnType<typeof foldEffect.of>[] = [];
  for (const [part, moved, from] of [
    [a, right, start + left.text.length + gap.length],
    [b, left, start],
  ] as const) {
    const original = begin(part);
    const delta = moved.text.length - (end(part) - original);
    foldedRanges(state).between(original, end(part), (foldFrom, foldTo) => {
      if (foldFrom >= part.marker.to && foldTo <= end(part))
        effects.push(
          foldEffect.of({
            from: from + foldFrom - original + delta,
            to: from + foldTo - original + delta,
          }),
        );
    });
  }
  return {
    changes,
    selection: { anchor: destination },
    effects,
    userEvent: 'move.line',
    scrollIntoView: tr.scrollIntoView,
  };
}

/** Adapt source markers after a native indentation command, within the same undo step. */
export function listEditing(
  host: {
    analyze(source: string): DocumentModel;
    registry: NumberingRegistry;
    reportAnalysisError?(error: unknown): void;
  },
  smartLists: () => boolean = () => false,
): Extension {
  const analysis = editorAnalysis(host);
  return [
    Prec.high(
      keymap.of([
        {
          key: 'Enter',
          run(view) {
            if (
              view.composing ||
              view.state.selection.ranges.length !== 1 ||
              !view.state.selection.main.empty
            )
              return false;
            const cursor = view.state.selection.main.head,
              line = view.state.doc.lineAt(cursor);
            const candidate = extendedMarker.exec(line.text);
            if (!candidate || line.from + candidate[0].length > cursor) return false;
            const model = analysis.current(view.state) ?? host.analyze(view.state.doc.toString()),
              source = model.source,
              entry = [...model.indexes.items.values()].find(
                ({ item }) =>
                  item.marker.from >= line.from &&
                  item.marker.to <= cursor &&
                  item.line === line.number - 1,
              );
            if (!entry?.list.numbering) return false;
            const { item, list } = entry,
              convention = list.numbering!,
              raw = source.slice(item.marker.from, item.marker.to);
            if (/^\d+[.)]$/.test(raw)) return false;
            const before = source.slice(line.from, item.marker.from);
            if (!/^[> \t]*$/.test(before)) return false;
            if (!source.slice(item.marker.to, line.to).trim()) {
              view.dispatch({
                changes: { from: item.marker.from, to: line.to },
                selection: { anchor: item.marker.from },
                userEvent: 'input',
              });
              return true;
            }
            let marker: string;
            if (raw.includes('@')) marker = '(@)';
            else if (raw.includes('#'))
              marker = convention.prefix + '#' + convention.suffix.trimEnd();
            else marker = numberedMarker(item.ordinal + 1, convention, host.registry);
            const gap = /^[ \t]*/.exec(source.slice(item.marker.to, line.to))![0] || ' ',
              insert = '\n' + before + marker + gap;
            let at = cursor;
            if (smartLists() && cursor === line.to) {
              foldedRanges(view.state).between(cursor, cursor, (from, to) => {
                if (from === cursor && to <= item.to) at = to;
              });
            }
            view.dispatch({
              changes: [
                { from: at, insert },
                ...list.items.flatMap((following) => {
                  if (following.marker.from <= at) return [];
                  const raw = source.slice(following.marker.from, following.marker.to);
                  if (/[#@]/.test(raw)) return [];
                  const next = numberedMarker(following.ordinal + 1, convention, host.registry);
                  return next === raw ? [] : [{ ...following.marker, insert: next }];
                }),
              ],
              selection: { anchor: at + insert.length },
              userEvent: 'input',
            });
            return true;
          },
        },
      ]),
    ),
    EditorState.transactionFilter.of((tr) => {
      if (
        tr.docChanged &&
        tr.isUserEvent('move.line') &&
        smartLists() &&
        !tr.startState.field(analysis.field, false)?.composing
      ) {
        const line = tr.startState.doc.lineAt(tr.startState.selection.main.head);
        if (extendedMarker.test(line.text)) {
          try {
            return moveListItem(
              tr,
              analysis.current(tr.startState) ?? host.analyze(tr.startState.doc.toString()),
              host.registry,
            );
          } catch (error) {
            host.reportAnalysisError?.(error);
          }
        }
      }
      if (
        !tr.docChanged ||
        tr.startState.field(analysis.field, false)?.composing ||
        tr.startState.doc.lines !== tr.newDoc.lines ||
        (!tr.isUserEvent('input.indent') && !tr.isUserEvent('delete.dedent'))
      )
        return tr;

      const moved = new Set<number>();
      const touched = new Set<number>();
      tr.changes.iterChanges((from, to, _start, _end, insert) => {
        const line = tr.startState.doc.lineAt(from);
        const last = tr.startState.doc.lineAt(to).number;
        for (let n = line.number; n <= last; n++) touched.add(n);
        const marker = extendedMarker.exec(line.text);
        if (
          marker &&
          to <= line.from + /^[> \t]*/.exec(line.text)![0].length &&
          /^[ \t]*$/.test(insert.toString())
        )
          moved.add(line.number - 1);
      });
      if (!moved.size) return tr;

      const parse = (source: string) => {
        try {
          return host.analyze(source);
        } catch (error) {
          host.reportAnalysisError?.(error);
        }
      };
      const before = analysis.current(tr.startState) ?? parse(tr.startState.doc.toString());
      if (!before) return tr;
      const affected = new Set<number>();
      const seeds: ChangeSpec[] = [];
      const carried = new Map<number, ChangeSpec>();
      const carriedRoots = new Set<number>();
      const smart = smartLists() && tr.startState.selection.ranges.every((range) => range.empty);
      for (const list of before.lists) {
        if (!list.numbering || !list.items.some((item) => moved.has(item.line))) continue;
        for (const item of list.items) {
          const raw = before.source.slice(item.marker.from, item.marker.to);
          if (raw.includes('@')) continue;
          affected.add(item.line);
          if (!moved.has(item.line)) continue;
          if (smart) {
            const count = carried.size;
            carryListBody(tr, item, touched, carried);
            if (carried.size !== count) carriedRoots.add(item.line);
          }
          if (raw.includes('#')) continue;
          const first = numberedMarker(1, list.numbering, host.registry);
          if (first !== raw)
            seeds.push({
              from: tr.changes.mapPos(item.marker.from, 1),
              to: tr.changes.mapPos(item.marker.to, -1),
              insert: first,
            });
        }
      }
      if (!affected.size) return tr;

      const move = ChangeSet.of([...carried.values()], tr.newDoc.length);
      const indented = move.apply(tr.newDoc);
      // A nested list must start at its first ordinal before the parser can recognize it.
      const seeded = ChangeSet.of(seeds, tr.newDoc.length).map(move);
      const after = parse(seeded.apply(indented).toString());
      if (!after) return tr;
      const positions = seeded.invertedDesc;
      const changes: ChangeSpec[] = [];
      for (const list of after.lists) {
        if (!list.numbering || !list.items.some((item) => affected.has(item.line))) continue;
        for (const item of list.items) {
          carriedRoots.delete(item.line);
          const from = positions.mapPos(item.marker.from, -1);
          const to = positions.mapPos(item.marker.to, 1);
          const raw = indented.sliceString(from, to);
          if (/[#@]/.test(raw)) continue;
          const next = numberedMarker(item.ordinal, list.numbering, host.registry);
          if (raw !== next) changes.push({ from, to, insert: next });
        }
      }
      if (carriedRoots.size) return tr;
      const edits = move.compose(ChangeSet.of(changes, indented.length));
      return edits.empty ? tr : [tr, { changes: edits, sequential: true }];
    }),
  ];
}
