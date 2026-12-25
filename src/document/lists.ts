import type { NumberingRegistry } from '../core/registry';
import type { ListConvention } from '../core/types';

/** The number, and the text before and after it. */
export function listMarker(
  ordinal: number,
  convention: ListConvention | undefined,
  registry: NumberingRegistry,
  system: string,
  forced = false,
): { prefix: string; text: string; suffix: string } {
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
  return {
    prefix: convention?.prefix ?? formatted.prefix,
    text,
    suffix: convention?.suffix ?? formatted.suffix,
  };
}

export function listLabel(...args: Parameters<typeof listMarker>): string {
  const { prefix, text, suffix } = listMarker(...args);
  return prefix + text + suffix.trimEnd();
}
