import type { CSL } from '@citation-js/core';
import type { CitationEnvironment } from '../../document/citations';
export type BibliographyItem = CSL;
export interface CitationResources extends CitationEnvironment {
  items: BibliographyItem[];
  style: string;
  locale?: string;
  uncited?: string[];
}
export interface CitationSettings {
  bibliography: string[];
  style: string;
}
