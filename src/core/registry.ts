import systems from '../generated/numbering.json';
import { formatRbnf } from './rbnf';
import type { FormatResult } from './types';

export interface NumberingSystem {
  type: string;
  digits?: string;
  rules?: string;
}
export class NumberingRegistry {
  readonly systems = new Map<string, NumberingSystem>(Object.entries(systems));
  readonly diagnostics = new Set<string>();
  readonly nativeSystems = new Set<string>();
  private intl = new Map<string, Intl.NumberFormat | null>();
  private formatted = new Map<string, FormatResult>();
  constructor() {
    try {
      for (const id of Intl.supportedValuesOf?.('numberingSystem') ?? [])
        this.nativeSystems.add(id);
    } catch {
      this.diagnostics.add(
        'Runtime numbering-system discovery is unavailable; numeric formatters are validated individually.',
      );
    }
  }
  has(name: string): boolean {
    return this.systems.has(name);
  }
  ids(): string[] {
    return [...this.systems.keys()].sort();
  }
  private numeric(
    n: number,
    id: string,
    digits: string,
  ): { text: string; tier: 'intl' | 'unicode' } {
    let formatter = this.intl.get(id);
    if (formatter === undefined) {
      try {
        const candidate = new Intl.NumberFormat('en', {
          numberingSystem: id,
          useGrouping: false,
          maximumFractionDigits: 0,
        });
        const actual = candidate.resolvedOptions().numberingSystem;
        // Validate all digits, not just a possibly coincidental sample.
        formatter =
          actual === id && [...digits].every((d, i) => candidate.format(i) === d)
            ? candidate
            : null;
      } catch {
        formatter = null;
      }
      this.intl.set(id, formatter);
    }
    if (formatter) return { text: formatter.format(n), tier: 'intl' };
    const table = [...digits];
    return { text: String(n).replace(/\d/g, (d) => table[Number(d)]), tier: 'unicode' };
  }
  format(n: number, requested: string, fallback = 'latn'): FormatResult {
    const result = this.formatValue(n, requested, fallback);
    if (result.diagnostic) this.diagnostics.add(result.diagnostic);
    return result;
  }
  /** Samples share the formatter cache without recording document fallbacks. */
  preview(n: number, requested: string, fallback = 'latn'): FormatResult {
    return this.formatValue(n, requested, fallback);
  }
  private formatValue(
    n: number,
    requested: string,
    fallback = 'latn',
    trail = new Set<string>(),
  ): FormatResult {
    if (!Number.isSafeInteger(n)) throw new RangeError('Semantic ordinal must be a safe integer');
    const key = `${n}/${requested}/${fallback}`;
    const cached = this.formatted.get(key);
    if (cached) return cached;
    const base = { requested, system: requested, prefix: '', suffix: '. ' };
    let result: FormatResult;
    try {
      const system = this.systems.get(requested);
      if (system?.type === 'numeric')
        result = { ...base, ...this.numeric(n, requested, system.digits!) };
      else if (system?.type === 'algorithmic') {
        let pattern: string | undefined;
        const text = formatRbnf(n, system.rules!, (p) => {
          pattern = p;
        });
        result = {
          ...base,
          text,
          tier: pattern ? 'fallback' : 'rbnf',
          diagnostic: pattern
            ? `${requested} uses its CLDR decimal fallback ${pattern}`
            : undefined,
        };
      } else throw new Error(`Unknown numbering system ${requested}`);
    } catch (e) {
      trail.add(requested);
      const target = !trail.has(fallback) && this.has(fallback) ? fallback : 'latn';
      if (trail.has(target)) throw e;
      result = {
        ...this.formatValue(n, target, 'latn', trail),
        requested,
        tier: 'fallback',
        diagnostic: `${requested}: ${String(e)}; using ${target}`,
      };
    }
    if (this.formatted.size >= 10000) this.formatted.clear();
    this.formatted.set(key, result);
    return result;
  }
  /** Localize the base ordinal and native occurrence; retain host punctuation. */
  formatReference(
    ordinal: number,
    occurrence: number,
    system: string,
    fallback = 'latn',
    separator = '-',
  ): string {
    const base = this.format(ordinal, system, fallback).text;
    return occurrence
      ? `${base}${separator}${this.format(occurrence, system, fallback).text}`
      : base;
  }
}
