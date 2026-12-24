import type { NativeNode } from '../../core/syntax';
import type { Span } from '../../core/types';
import { attributeEnd, parseAttributeList } from '../attributes/parse';

/** Search only syntax ranges already attached by the native extension pipeline. */
export function authoredTarget(
  source: string,
  node: NativeNode,
  span: (position: NonNullable<NativeNode['position']>) => Span,
): Span | undefined {
  const id = node.documentTarget?.id;
  if (!id || !node.position) return;
  const ranges = (node.presentation?.hidden ?? []).map(span);
  if (node.div && node.fences?.[0]) ranges.push(span(node.fences[0]));
  for (const child of node.children ?? []) {
    if (node.figure && child.presentation?.element === 'embed')
      ranges.push(...child.presentation.hidden.map(span));
    if (node.table && child.caption?.suffix && child.position) {
      const { from, to } = span(child.position);
      const tail = source.slice(from, to).trimEnd();
      const suffix = child.caption.suffix.trim();
      if (tail.endsWith(suffix))
        ranges.push({ from: from + tail.length - suffix.length, to: from + tail.length });
    }
  }
  const markers = new Map<number, Span>();
  for (const { from, to } of ranges) {
    const raw = source.slice(from, to);
    // A range may include the Div fence. Only its trailing list is eligible.
    for (let start = raw.indexOf('{'); start >= 0; start = raw.indexOf('{', start + 1)) {
      if (start && raw[start - 1] === '\\') continue;
      const end = attributeEnd(raw, start);
      if (!end) continue;
      if (/^[\s:]*$/.test(raw.slice(end))) {
        let marker: Span | undefined;
        const offset = from + start;
        const list = parseAttributeList(raw.slice(start, end), (a, b) => {
          marker = { from: offset + a, to: offset + b };
        });
        if (list?.attributes.id === id && marker && source.slice(marker.from, marker.to) === id)
          markers.set(marker.from, marker);
      }
      start = end - 1;
    }
  }
  if (markers.size === 1) return markers.values().next().value;
}
