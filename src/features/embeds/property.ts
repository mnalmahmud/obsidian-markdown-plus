/** What a value embed names: a property, or a cell of the table with this block ID. */
export interface ValueLink {
  readonly path: string;
  readonly block?: string;
  readonly name: string;
}

/** `Prices#:limits.daily` or `Results#^tbl-main:Total.Count`. */
export function valueLink(link: string): ValueLink | undefined {
  const match = /^([^#]*)#(?:\^([\w-]+))?:(.+)$/.exec(link);
  return match ? { path: match[1], block: match[2], name: match[3].trim() } : undefined;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** What a sentence can show: one text, or the items of a flat list. */
export function propertyText(value: unknown): string[] | undefined {
  const items = Array.isArray(value) ? value : [value];
  const texts = items.filter((item) => item !== null && item !== undefined && item !== '');
  return texts.length && !texts.some(isObject) ? texts.map(String) : undefined;
}

/** Obsidian ignores case in property names. A dot leads into a nested property. */
export function propertyValue(properties: unknown, name: string): unknown {
  if (!isObject(properties)) return;
  const own = (wanted: string) =>
    Object.hasOwn(properties, wanted)
      ? wanted
      : Object.keys(properties).find((key) => key.toLowerCase() === wanted.toLowerCase());
  const key = own(name);
  if (key !== undefined) return properties[key];
  const dot = name.indexOf('.'),
    parent = dot < 0 ? undefined : own(name.slice(0, dot));
  return parent === undefined ? undefined : propertyValue(properties[parent], name.slice(dot + 1));
}

/** Every property that a link can name, with its value. */
export function propertyNames(properties: unknown, parent = ''): { name: string; text: string }[] {
  if (!isObject(properties)) return [];
  return Object.entries(properties).flatMap(([key, value]) => {
    const name = parent + key,
      text = propertyText(value);
    if (!text && isObject(value)) return propertyNames(value, `${name}.`);
    return /[[\]|#]/.test(name) ? [] : [{ name, text: text?.join(', ') ?? '' }];
  });
}
