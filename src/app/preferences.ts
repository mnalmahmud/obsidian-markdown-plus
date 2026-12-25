import type { CitationSettings } from '../features/citations/types';

export interface Settings {
  smartPunctuation: boolean;
  /** One callout type per line. */
  callouts: string;
  /** LaTeX commands for all notes. */
  macros: string;
  citations: CitationSettings;
}
export function readSettings(value: unknown): Settings {
  const saved = value as Partial<Settings> | undefined;
  const citations = saved?.citations;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return {
    callouts: text(saved?.callouts),
    macros: text(saved?.macros),
    smartPunctuation: saved?.smartPunctuation === true,
    citations: {
      bibliography: Array.isArray(citations?.bibliography)
        ? citations.bibliography.filter((path): path is string => typeof path === 'string')
        : [],
      style: typeof citations?.style === 'string' && citations.style ? citations.style : 'apa',
    },
  };
}
