export interface CalloutType {
  readonly name: string;
  readonly color?: string;
  readonly icon?: string;
}
/** The colors of a theme, which also change with the light and dark mode. */
export const themeColors = [
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'pink',
] as const;

/** One line of the setting: `recipe: orange, chef-hat`. The color or the icon can be missing. */
export function calloutType(line: string): CalloutType | undefined {
  const match = /^\s*([^\s:[\]|]+)\s*:\s*(.*?)\s*$/.exec(line);
  if (!match) return;
  let color: string | undefined, icon: string | undefined;
  for (const part of match[2].toLowerCase().split(/\s*,\s*/)) {
    if (/^#[\da-f]{6}$/.test(part) || (themeColors as readonly string[]).includes(part))
      color = part;
    else if (/^[a-z][\w-]*$/.test(part)) icon = part;
    else return;
  }
  return { name: match[1].toLowerCase(), color, icon };
}
export const calloutTypes = (setting: string): CalloutType[] =>
  setting.split('\n').flatMap((line) => calloutType(line) ?? []);

/** Obsidian 1.9 wants `r, g, b` as the color of a callout. Later versions want a CSS color. */
export function calloutColor(color: string, triple: boolean): string {
  if (!color.startsWith('#')) return `var(--color-${color}${triple ? '-rgb' : ''})`;
  if (!triple) return color;
  return [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)).join(', ');
}
