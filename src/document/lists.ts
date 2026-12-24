import type { NumberingRegistry } from '../core/registry';
import type { ListConvention } from '../core/types';

export function listLabel(
  ordinal: number,
  convention: ListConvention | undefined,
  registry: NumberingRegistry,
  system: string,
  forced = false,
): string {
  let text: string;
  if (!forced && convention?.style.endsWith('alpha') && ordinal > 0) {
    text = '';
    let n = ordinal;
    while (n > 0) {
      n--;
      text = String.fromCharCode(97 + (n % 26)) + text;
      n = Math.floor(n / 26);
    }
    if (convention.style === 'upper-alpha') text = text.toUpperCase();
  } else {
    const selected =
      !forced && convention?.style.endsWith('roman')
        ? ordinal >= 1 && ordinal <= 3999
          ? convention.style === 'upper-roman'
            ? 'roman'
            : 'romanlow'
          : 'latn'
        : system;
    text = registry.format(ordinal, selected).text;
  }
  const formatted = registry.format(ordinal, system);
  return (
    (convention?.prefix ?? formatted.prefix) +
    text +
    (convention?.suffix ?? formatted.suffix).trimEnd()
  );
}

export function listCounterStyle(convention: ListConvention): string {
  if (!convention.prefix && convention.suffix === '. ') return convention.style;
  return `extended-markdown-list-${convention.style}-${convention.prefix ? 'parens' : 'paren'}`;
}
