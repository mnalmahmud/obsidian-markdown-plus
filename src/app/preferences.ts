import type { CitationSettings } from '../features/citations/types';

export interface Settings {
  smartPunctuation: boolean;
  citations: CitationSettings;
}
export function readSettings(value: unknown): Settings {
  const saved = value as Partial<Settings> | undefined;
  const citations = saved?.citations;
  return {
    smartPunctuation: saved?.smartPunctuation === true,
    citations: {
      bibliography: Array.isArray(citations?.bibliography)
        ? citations.bibliography.filter((path): path is string => typeof path === 'string')
        : [],
      style: typeof citations?.style === 'string' && citations.style ? citations.style : 'apa',
    },
  };
}
