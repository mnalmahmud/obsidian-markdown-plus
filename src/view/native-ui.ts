import { renderMatches, setIcon, type SearchMatches } from 'obsidian';

interface Translations {
  exists(key: string, values?: object): boolean;
  t(key: string, values?: object): string;
}

/** Obsidian's own words, in the reader's language. The English text is for versions without them. */
export function nativeText(key: string, english: string, values?: object): string {
  const { i18next } = window as { i18next?: Translations };
  return i18next?.exists(key, values) ? i18next.t(key, values) : english;
}

/** "1 link" or "3 links". */
export function nativeCount(noun: 'link' | 'file' | 'item' | 'properties', count: number): string {
  const [one, many] = noun === 'properties' ? ['property', 'properties'] : [noun, `${noun}s`];
  return nativeText(`nouns.${noun}WithCount`, `${count} ${count === 1 ? one : many}`, { count });
}

/** A row like those in Obsidian's own suggestion lists. */
export function renderSuggestionRow(
  element: HTMLElement,
  title: string,
  { note, icon, matches }: { note?: string; icon?: string; matches?: SearchMatches } = {},
): void {
  element.addClass('mod-complex');
  if (icon) setIcon(element.createDiv('suggestion-icon').createSpan('suggestion-flair'), icon);
  const content = element.createDiv('suggestion-content');
  renderMatches(content.createDiv('suggestion-title'), title, matches ?? null);
  if (note) content.createDiv({ cls: 'suggestion-note', text: note });
}
