import locales from '../generated/locales.json';
import likelyData from '../generated/likely-subtags.json';
import rangesData from '../generated/scripts.json';
import scriptData from '../generated/script-metadata.json';
import numbering from '../generated/numbering.json';
import type { Context, Metadata } from './types';
import type { NumberingRegistry } from './registry';
type LocalePreference = {
  default: string;
  native?: string;
  traditional?: string;
  finance?: string;
};
const preferences = locales as Record<string, LocalePreference>;
const likely = likelyData as Record<string, string>;
const ranges = rangesData as [number, number, string][];
const scripts = scriptData as Record<string, { rtl: boolean }>;
const localeCache = new Map<string, string>();
const digitSystems = new Map<string, Set<string>>();
for (const [id, system] of Object.entries(numbering)) {
  if (system.type !== 'numeric') continue;
  for (const digit of (system as { digits: string }).digits) {
    const ids = digitSystems.get(digit) ?? new Set<string>();
    ids.add(id);
    digitSystems.set(digit, ids);
  }
}
function numeralUsage(prose: string): Set<string> {
  const systems = new Set<string>();
  for (const char of prose) for (const id of digitSystems.get(char) ?? []) systems.add(id);
  return systems;
}
/** Plain prose edits must not change the document-wide evidence used by ambiguous scripts. */
export function sameNumeralUsage(before: string, after: string): boolean {
  const a = numeralUsage(before),
    b = numeralUsage(after);
  return a.size === b.size && [...a].every((system) => b.has(system));
}

function uniqueUsage(usage: Set<string>, candidates: Set<string>): string | undefined {
  const matches = [...candidates].filter((id) => usage.has(id));
  return matches.length === 1 ? matches[0] : undefined;
}

export function scriptOf(character: string): string | undefined {
  const cp = character.codePointAt(0)!;
  let lo = 0,
    hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1,
      [a, b, s] = ranges[mid];
    if (cp < a) hi = mid - 1;
    else if (cp > b) lo = mid + 1;
    else return s === 'Zyyy' || s === 'Zinh' ? undefined : s;
  }
  return undefined;
}
export function proseScript(prose: string): string | undefined {
  // Use the bundled UCD even when the host's RegExp Unicode version is older.
  // Common and Inherited characters are filtered by scriptOf itself.
  for (const char of prose) {
    const script = scriptOf(char);
    if (script) return script;
  }
  return undefined;
}
export function directionOf(prose: string): 'rtl' | 'ltr' | undefined {
  const script = proseScript(prose);
  return script ? (scripts[script]?.rtl ? 'rtl' : 'ltr') : undefined;
}
function numberingRequest(lang: string): string | undefined {
  try {
    return new Intl.Locale(lang.replaceAll('_', '-')).numberingSystem;
  } catch {
    return;
  }
}
export function numberingForLocale(lang: string): string | undefined {
  const cached = localeCache.get(lang);
  if (cached) return cached;
  try {
    const locale = new Intl.Locale(lang.replaceAll('_', '-'));
    const requested = locale.numberingSystem;
    if (requested && !['native', 'traditio', 'finance'].includes(requested))
      return Object.hasOwn(numbering, requested) ? requested : undefined;
    const base = locale.baseName;
    const maximized =
      likely[base] ??
      likely[locale.language + (locale.script ? '-' + locale.script : '')] ??
      likely[locale.language];
    const candidates = [
      base,
      ...(locale.script ? [`${locale.language}-${locale.script}`] : []),
      ...(maximized ? [maximized.split('-').slice(0, 2).join('-')] : []),
      locale.language,
    ];
    for (const key of candidates) {
      const p = preferences[key];
      if (p) {
        const result =
          requested === 'traditio'
            ? (p.traditional ?? p.native ?? p.default)
            : requested === 'finance'
              ? (p.finance ?? p.default)
              : (p.native ?? p.default);
        if (localeCache.size >= 1024) localeCache.clear();
        localeCache.set(lang, result);
        return result;
      }
    }
  } catch {
    /* Invalid metadata is reported by the document resolver. */
  }
  return undefined;
}
const scriptSystems = new Map<string, Set<string>>();
const scriptLocaleSystems = new Map<string, Set<string>>();
for (const [locale, maximized] of Object.entries(likely)) {
  if (locale.startsWith('und')) continue;
  const script = maximized.split('-')[1],
    system = numberingForLocale(locale);
  const digits = (numbering as Record<string, { digits?: string }>)[system ?? '']?.digits;
  // A locale's digits from an unrelated script do not establish a convention
  // for transliterated prose. Common-script decimal digits remain applicable.
  if (system && digits && [...digits].every((d) => scriptOf(d) === undefined)) {
    const all = scriptLocaleSystems.get(script) ?? new Set<string>();
    all.add(system);
    scriptLocaleSystems.set(script, all);
  }
  // Generic Latin fallbacks in a minority locale are not evidence that prose in
  // another script uses Latin digits. Competing native digit sets (Arab, for
  // example) remain ambiguous and require language metadata.
  if (
    system &&
    digits &&
    ([...digits].some((d) => scriptOf(d) === script) || (script === 'Latn' && system === 'latn'))
  ) {
    const set = scriptSystems.get(script) ?? new Set<string>();
    set.add(system);
    scriptSystems.set(script, set);
  }
}
export class ContextResolver {
  private documentUsage: Set<string>;
  constructor(
    readonly registry: NumberingRegistry,
    readonly diagnostics: string[],
    prose = '',
  ) {
    this.documentUsage = numeralUsage(prose);
  }
  explicit(
    meta: Metadata | undefined,
    inherited?: Context,
    reason = 'explicit metadata',
  ): Context | undefined {
    if (!meta) return;
    const system = meta.lang ? numberingForLocale(meta.lang) : undefined;
    if (system && !this.registry.has(system)) {
      this.diagnostics.push(`Unsupported numbering preference: ${system}`);
      return;
    }
    if (meta.lang && !system) {
      const requested = numberingRequest(meta.lang);
      this.diagnostics.push(
        requested
          ? `Unsupported Unicode numbering preference: ${requested}`
          : `Unrecognized language preference: ${meta.lang}`,
      );
    }
    if (system)
      return {
        ...inherited,
        ...meta,
        system,
        origin: 'metadata',
        forced: !!meta.lang && !!numberingRequest(meta.lang),
        reason,
        explicitDir: meta.dir ?? inherited?.explicitDir,
      };
    if (meta.dir && inherited) return { ...inherited, dir: meta.dir, explicitDir: meta.dir };
  }
  prose(prose: string, inherited?: Context, reason = 'prose script'): Context | undefined {
    const script = proseScript(prose);
    if (!script) return;
    const systems = scriptSystems.get(script) ?? scriptLocaleSystems.get(script);
    if (systems && systems.size > 1 && inherited?.lang) return inherited;
    let system = systems?.size === 1 ? [...systems][0] : undefined;
    if (systems && systems.size > 1) {
      const local = uniqueUsage(numeralUsage(prose), systems);
      system = local ?? uniqueUsage(this.documentUsage, systems);
      if (system) reason += local ? '; local numeral usage' : '; document numeral usage';
      else {
        const message = `Ambiguous script ${script}: set lang to choose its numeral convention.`;
        if (!this.diagnostics.includes(message)) this.diagnostics.push(message);
      }
    }
    if (system && this.registry.has(system))
      return {
        system,
        dir: inherited?.explicitDir ?? directionOf(prose),
        explicitDir: inherited?.explicitDir,
        origin: 'prose',
        reason,
      };
    return inherited;
  }
  fallback(meta?: Metadata): Context {
    return (
      this.explicit(meta) ?? {
        system: 'latn',
        dir: meta?.dir,
        explicitDir: meta?.dir,
        origin: 'fallback',
        reason: 'Latin decimal fallback',
      }
    );
  }
}
