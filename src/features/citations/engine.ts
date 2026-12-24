export { documentCitations } from './order';
import CSL from 'citeproc';
import { Cite } from '@citation-js/core';
import '@citation-js/plugin-bibtex';
import { gunzipSync, strFromU8 } from 'fflate/browser';
import compressed from '../../generated/citations-compressed.json';
const assets = JSON.parse(
  strFromU8(gunzipSync(Uint8Array.from(atob(compressed), (c) => c.charCodeAt(0)))),
) as {
  styles: Record<string, string>;
  locales: Record<string, string>;
};
import type { CitationSyntax } from './syntax';

import type { BibliographyItem } from './types';
export type { BibliographyItem } from './types';
export interface CitationRequest extends CitationSyntax {
  id: string;
  /** Assigned by native footnote sequencing, when a note-based style is selected. */
  note: number;
  withinNote?: boolean;
}
export interface CitationResult {
  clusters: Record<string, string>;
  entries: Record<string, string>;
  authors: Record<string, string>;
  bibliography: string;
  noteStyle: boolean;
  missing: string[];
}
export function readBibliography(source: string): BibliographyItem[] {
  const text = source.trimStart(),
    parsed = /^[\[{]/.test(text)
      ? JSON.parse(text)
      : new Cite(text, {
          forceType: '@biblatex/text',
          generateGraph: false,
        } as ConstructorParameters<typeof Cite>[1]).data,
    items: BibliographyItem[] = Array.isArray(parsed) ? parsed : [parsed];
  if (
    items.some(
      (item) =>
        !item ||
        typeof item !== 'object' ||
        !(
          (typeof item.id === 'string' && item.id.length > 0) ||
          (typeof item.id === 'number' && Number.isFinite(item.id))
        ) ||
        typeof item.type !== 'string' ||
        !item.type,
    )
  )
    throw Error('Every bibliography item needs an identifier and a CSL type');
  const ids = new Set<string>();
  for (const item of items) {
    const id = String(item.id);
    if (ids.has(id)) throw Error(`Duplicate bibliography identifier: ${id}`);
    ids.add(id);
    item.id = id;
  }
  return items;
}
export function citationStyle(style: string): string {
  return assets.styles[style as keyof typeof assets.styles] ?? style;
}
export function citationLocale(locale: string): string {
  const locales = assets.locales as Record<string, string>;
  return locales[locale] ?? locales[locale.split('-')[0]] ?? locales['en-US'];
}
export function formatCitations(
  requests: readonly CitationRequest[],
  items: readonly BibliographyItem[],
  options: { style: string; locale?: string; uncited?: string[] },
): CitationResult {
  const references = new Map(items.map((item) => [String(item.id), item])),
    missing = new Set<string>(),
    system = { retrieveItem: (id: string) => references.get(id), retrieveLocale: citationLocale },
    style = citationStyle(options.style),
    engine = new CSL.Engine(system, style, options.locale);
  engine.setOutputFormat('html');
  const ids = [...new Set(requests.flatMap((request) => request.items.map((item) => item.id)))];
  for (const id of ids) if (!references.has(id)) missing.add(id);
  engine.updateItems(ids.filter((id) => references.has(id)));
  const uncited = options.uncited?.includes('*') ? [...references.keys()] : (options.uncited ?? []);
  engine.updateUncitedItems(uncited.filter((id) => references.has(id)));
  const before: [string, number][] = [],
    clusters: Record<string, string> = Object.create(null),
    authors: Record<string, string> = Object.create(null);
  const separateAuthors =
    engine.opt.xclass === 'note' ||
    /<category\b[^>]*citation-format=["'](?:numeric|label)["']/.test(style);
  let names: InstanceType<typeof CSL.Engine> | undefined;
  const escape = (value: string) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  for (const request of requests) {
    const known = request.items.filter((item) => references.has(item.id));
    if (!known.length || known.length !== request.items.length) continue;
    const citation = {
      citationID: request.id,
      citationItems: known.map((item) => ({
        ...item,
        ...(request.narrative && engine.opt.xclass === 'note' ? { 'suppress-author': true } : {}),
        prefix: item.prefixMarkup ?? (item.prefix ? escape(item.prefix) : undefined),
        suffix: item.suffixMarkup ?? (item.suffix ? escape(item.suffix) : undefined),
      })),
      properties: {
        noteIndex: engine.opt.xclass === 'note' || request.withinNote ? request.note : 0,
        ...(request.narrative && !separateAuthors ? { mode: 'composite' as const } : {}),
      },
    };
    if (request.narrative && separateAuthors) {
      names ??= new CSL.Engine(system, style, options.locale);
      names.updateItems(ids.filter((id) => references.has(id)));
      const nameRequest = {
        citationID: 'name-' + request.id,
        citationItems: known.map((item) => ({ id: item.id })),
        properties: { noteIndex: 0, mode: 'author-only' as const },
      };
      let author =
        names
          .processCitationCluster(nameRequest, [], [])[1]
          .find((update) => update[2] === nameRequest.citationID)?.[1] ?? '';
      if (author.includes('[NO_PRINTED_FORM]')) author = '';
      authors[request.id] = author;
    }
    const updates = engine.processCitationCluster(citation, before, [])[1];
    before.push([request.id, citation.properties.noteIndex]);
    for (const [_index, html, id] of updates)
      clusters[id] =
        (engine.opt.xclass !== 'note' ||
          requests.find((request) => request.id === id)?.withinNote) &&
        authors[id]
          ? authors[id] + ' ' + html
          : html;
  }
  const bibliography = engine.makeBibliography(),
    entries: Record<string, string> = Object.create(null);
  let html = '';
  if (bibliography) {
    const ids = bibliography[0].entry_ids as string[][];
    bibliography[1].forEach((entry, index) => {
      const keys = ids[index] ?? [];
      for (const id of keys) entries[id] = entry;
      html += keys.map((id) => `<span id="ref-${encodeURIComponent(id)}"></span>`).join('') + entry;
    });
    const layout = bibliography[0],
      lineSpacing = Number(layout.linespacing),
      entrySpacing = Number(layout.entryspacing),
      offset = Number(layout.maxoffset);
    const attributes = [
      Number.isFinite(lineSpacing) && lineSpacing > 0 ? `line-height:${lineSpacing}` : '',
      Number.isFinite(entrySpacing) && entrySpacing >= 0
        ? `--csl-entry-spacing:${entrySpacing}em`
        : '',
      Number.isFinite(offset) && offset >= 0 ? `--csl-label-width:${Math.max(2, offset)}ch` : '',
    ]
      .filter(Boolean)
      .join(';');
    html = `<div class="csl-bib-body${layout.hangingindent ? ' csl-hanging-indent' : ''}" style="${attributes}">${html}</div>`;
  }
  return {
    clusters,
    entries,
    authors,
    bibliography: html,
    noteStyle: engine.opt.xclass === 'note',
    missing: [...missing],
  };
}
