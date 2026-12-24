import type { NumberingRegistry } from '../../core/registry';

export function headingNumber(
  parts: readonly (number | string)[],
  system: string,
  registry: NumberingRegistry,
): string {
  return parts
    .map((part) => (typeof part === 'number' ? registry.format(part, system).text : part))
    .join('.');
}
