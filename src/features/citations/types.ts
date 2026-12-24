import type { CSL } from '@citation-js/core';
export type BibliographyItem = CSL;
export interface CitationEnvironment {
  noteStyle: boolean;
  identifiers: string[];
  includeUncited?: boolean;
  terms: Record<string, string>;
}
export interface CitationResources extends CitationEnvironment {
  items: BibliographyItem[];
  style: string;
  locale?: string;
  uncited?: string[];
}
