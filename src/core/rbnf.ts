import { RuleBasedNumberFormat } from '@pointnet/cldr-spellout';
import data from '../generated/rbnf.json';
/** Keep CLDR decimal fallback reporting and Indian grouping at the host boundary. */
class Formatter extends RuleBasedNumberFormat {
  fallback?: (pattern: string) => void;
  override createNumberFormat(pattern: string) {
    const base = super.createNumberFormat(pattern);
    const native =
      pattern === '#,##,##0' ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }) : base;
    const format = (n: number) => native.format(n);
    return {
      ...base,
      format: (n: number) => {
        if (pattern === '#,##,##0' && format(1000000) !== '10,00,000')
          throw Error('This runtime cannot provide the CLDR Indian-grouping fallback');
        if (pattern.includes('#')) this.fallback?.(pattern);
        return format(n);
      },
    };
  }
}
const compiled = new Map<string, Formatter>();
export function formatRbnf(value: number, reference: string, fallback?: (pattern: string) => void) {
  if (!Number.isSafeInteger(value)) throw new RangeError('Ordinal must be a safe integer');
  const parts = reference.split('/');
  const [locale, group, name] =
    parts.length === 3 ? parts : ['root', 'NumberingSystemRules', reference];
  const key = `${locale}/${group}`;
  let formatter = compiled.get(key);
  if (!formatter) {
    const rules = (data as Record<string, Record<string, string>>)[locale]?.[group];
    if (!rules) throw Error(`Missing CLDR rule group ${key}`);
    formatter = new Formatter(rules.trim(), 'en');
    compiled.set(key, formatter);
  }
  const previous = formatter.fallback;
  formatter.fallback = fallback;
  try {
    return formatter.format(value, `%${name}`);
  } finally {
    formatter.fallback = previous;
  }
}
