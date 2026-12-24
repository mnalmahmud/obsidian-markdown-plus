import type { NumberingRegistry } from '../core/registry';

/** The generated page id of a heading. */
export const headingId = (scope: string, index: number) =>
  `extended-markdown-heading-${encodeURIComponent(scope)}-${index}`;

export function headingNumber(
  parts: readonly (number | string)[],
  system: string,
  registry: NumberingRegistry,
): string {
  return parts
    .map((part) => (typeof part === 'number' ? registry.format(part, system).text : part))
    .join('.');
}
