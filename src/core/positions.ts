import type { NativeNode } from './syntax';
import type { Span } from './types';
export type SourcePoint = NonNullable<NativeNode['position']>['start'];

export function intersects(a: Span, b: Span): boolean {
  return a.from <= b.to && a.to >= b.from;
}
/** The line at this place, without its line break. */
export function lineAt(source: string, at: number): Span {
  const end = source.indexOf('\n', at);
  return { from: at && source.lastIndexOf('\n', at - 1) + 1, to: end < 0 ? source.length : end };
}
export function advancePoint(start: SourcePoint, source: string): SourcePoint {
  const lines = source.split('\n');
  return {
    offset: start.offset + source.length,
    line: start.line + lines.length - 1,
    column: lines.length === 1 ? start.column + source.length : lines.at(-1)!.length + 1,
  };
}
export function offsetNode(node: NativeNode, delta: number): void {
  for (const range of [
    ...(node.position ? [node.position] : []),
    ...(node.fences ?? []),
    ...(node.presentation?.hidden ?? []),
  ])
    for (const point of [range.start, range.end]) {
      point.offset += delta;
      if (point.line === 1) point.column += delta;
    }
}
