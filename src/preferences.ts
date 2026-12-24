import { defaultFeatures, type FeatureFlags } from './core/features';

interface Preferences {
  smartPunctuation: boolean;
  citations: { bibliography: string[]; style: string };
}
export interface Settings {
  /** Runtime parser capabilities, not user-facing feature switches. */
  features: FeatureFlags;
  citations: Preferences['citations'];
}
export function readSettings(value: unknown): Settings {
  const saved = value as Partial<Preferences> | undefined;
  const citations = saved?.citations;
  return {
    features: {
      ...defaultFeatures,
      smartPunctuation: saved?.smartPunctuation === true,
    },
    citations: {
      bibliography: Array.isArray(citations?.bibliography)
        ? citations.bibliography.filter((path): path is string => typeof path === 'string')
        : [],
      style: typeof citations?.style === 'string' && citations.style ? citations.style : 'apa',
    },
  };
}
export function storedSettings(settings: Settings): Preferences {
  return {
    smartPunctuation: settings.features.smartPunctuation,
    citations: settings.citations,
  };
}
