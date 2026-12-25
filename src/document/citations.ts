import type { CitationSyntax, CitationItem } from '../core/types';
export type { CitationItem, CitationSyntax } from '../core/types';
/** What the parser needs to know about a note's bibliography. */
export interface CitationEnvironment {
  noteStyle: boolean;
  identifiers: string[];
  includeUncited?: boolean;
  terms: Record<string, string>;
}
/** Formatted citations of one note, as HTML. */
export interface CitationResult {
  clusters: Record<string, string>;
  entries: Record<string, string>;
  authors: Record<string, string>;
  bibliography: string;
  noteStyle: boolean;
  missing: string[];
}
const plainKey = /^[\p{L}\p{N}_]+(?:[:.#$%&+?<>~\/-][\p{L}\p{N}_]+)*/u;
function key(source: string) {
  const match = /^(-?)@/.exec(source);
  if (!match) return;
  const start = match[0].length;
  if (source[start] === '{') {
    const end = source.indexOf('}', start + 1);
    if (end < 0 || end === start + 1) return;
    return {
      id: source.slice(start + 1, end),
      start: start + 1,
      suppressed: !!match[1],
      length: end + 1,
    };
  }
  const value = plainKey.exec(source.slice(start))?.[0];
  return value
    ? { id: value, start, suppressed: !!match[1], length: start + value.length }
    : undefined;
}
/** Balanced delimiters keep semicolons in braced keys and locators intact. */
function parts(source: string, close: string) {
  const result: string[] = [];
  let braces = 0,
    brackets = 0,
    code = 0,
    start = 0;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '\\') {
      i++;
      continue;
    }
    if (char === '`') {
      let width = 1;
      while (source[i + width] === '`') width++;
      code = code === width ? 0 : code || width;
      i += width - 1;
      continue;
    }
    if (code) continue;
    if (char === '{') braces++;
    else if (char === '}') {
      if (!braces) return;
      braces--;
    }
    if (braces) continue;
    if (char === '[') brackets++;
    else if (char === ']') {
      if (!brackets && close === ']') {
        result.push(source.slice(start, i));
        return { values: result, length: i + 1 };
      }
      if (!brackets) return;
      brackets--;
    }
    if (char === ';' && !brackets) {
      result.push(source.slice(start, i));
      start = i + 1;
    }
    if (char === '\n' && source[i + 1] === '\n') return;
  }
}
export type LocatorTerms = ReadonlyMap<string, string>;
const longestFirst = new WeakMap<LocatorTerms, [string, string][]>();
export function locator(
  source: string,
  terms: LocatorTerms,
): Pick<CitationItem, 'locator' | 'label' | 'suffix'> {
  let value = source.replace(/^\s*,?\s*/, '');
  if (value.startsWith('{')) {
    const end = value.indexOf('}');
    if (end < 0) return { suffix: source };
    const forced = value.slice(1, end),
      rest = value.slice(end + 1);
    if (!forced) return { suffix: rest };
    const parsed = locator(forced, terms);
    const prefix = parsed.locator ? forced.indexOf(parsed.locator) : 0;
    return {
      locator: forced.slice(Math.max(0, prefix)),
      label: parsed.label ?? 'page',
      suffix: rest.trimStart(),
    };
  }
  let label = 'page';
  let candidates = longestFirst.get(terms);
  if (!candidates) {
    candidates = [...terms].sort((a, b) => b[0].length - a[0].length);
    longestFirst.set(terms, candidates);
  }
  for (const [term, name] of candidates) {
    if (
      value.toLocaleLowerCase().startsWith(term.toLocaleLowerCase()) &&
      (!/[\p{L}\p{N}]/u.test(value[term.length] ?? '') || /[.§¶]$/.test(term))
    ) {
      label = name;
      value = value.slice(term.length).trimStart();
      break;
    }
  }
  const match = /^(?:\d+|[ivxlcdm]+)(?:\s*[-–,]\s*(?:\d+|[ivxlcdm]+))*(?![\p{L}\p{N}])/iu.exec(
    value,
  );
  if (!match) return { suffix: source };
  return { locator: match[0], label, suffix: value.slice(match[0].length).trimStart() };
}
export function parseCitation(
  source: string,
  terms: LocatorTerms,
  onKey?: (id: string, offset: number) => void,
): CitationSyntax | undefined {
  if (source.startsWith('[') && !['[', '^'].includes(source[1])) {
    const cluster = parts(source.slice(1), ']');
    if (!cluster || /^(?:\(|\[)/.test(source.slice(cluster.length + 1))) return;
    const items: CitationItem[] = [];
    let offset = 1;
    for (const part of cluster.values) {
      let found: ReturnType<typeof key>,
        at = -1;
      for (let i = 0; i < part.length; i++) {
        if (part[i] === '\\') {
          i++;
          continue;
        }
        if (
          (part[i] === '@' || (part[i] === '-' && part[i + 1] === '@')) &&
          (i === 0 || !/[\p{L}\p{N}_/]/u.test(part[i - 1]))
        ) {
          found = key(part.slice(i));
          if (found) {
            at = i;
            break;
          }
        }
      }
      if (!found) return;
      onKey?.(found.id, offset + at + found.start);
      offset += part.length + 1;
      const tail = part.slice(at + found.length),
        prefix = part.slice(0, at).trim();
      items.push({
        id: found.id,
        ...(prefix ? { prefix: prefix + ' ' } : {}),
        ...(found.suppressed ? { 'suppress-author': true } : {}),
        ...locator(tail, terms),
      });
    }
    return { items, narrative: false, length: cluster.length + 1 };
  }
  const item = key(source);
  if (!item) return;
  onKey?.(item.id, item.start);
  let length = item.length,
    details = {};
  const following = /^[ \t]+\[/.exec(source.slice(length));
  if (following) {
    const bracket = parts(source.slice(length + following[0].length), ']');
    if (bracket && bracket.values.length === 1 && !bracket.values[0].includes('@')) {
      details = locator(bracket.values[0], terms);
      length += following[0].length + bracket.length;
    }
  }
  return {
    items: [{ id: item.id, ...(item.suppressed ? { 'suppress-author': true } : {}), ...details }],
    narrative: !item.suppressed,
    length,
  };
}
