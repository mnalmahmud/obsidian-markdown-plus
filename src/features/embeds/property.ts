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

/** The keys that a name leads through. Obsidian ignores case. A dot leads into a nested property. */
function propertyKeys(properties: unknown, name: string): string[] | undefined {
  if (!isObject(properties)) return;
  const own = (wanted: string) =>
    Object.hasOwn(properties, wanted)
      ? wanted
      : Object.keys(properties).find((key) => key.toLowerCase() === wanted.toLowerCase());
  const key = own(name);
  if (key !== undefined) return [key];
  const dot = name.indexOf('.'),
    parent = dot < 0 ? undefined : own(name.slice(0, dot));
  const rest =
    parent === undefined ? undefined : propertyKeys(properties[parent], name.slice(dot + 1));
  return rest && [parent!, ...rest];
}

export function propertyValue(properties: unknown, name: string): unknown {
  return propertyKeys(properties, name)?.reduce(
    (value, key) => (value as Record<string, unknown>)[key],
    properties,
  );
}

/**
 * The new name of a property. Its key is gone, and one new key beside it has the same value.
 * Nothing when there is no such key, and `null` while the new key cannot be used in a link yet.
 */
export function renamedProperty(
  before: unknown,
  after: unknown,
  name: string,
): string | null | undefined {
  const keys = propertyKeys(before, name);
  if (!keys || propertyKeys(after, name)) return name;
  if (!isObject(after)) return null;
  const path: string[] = [];
  let old: unknown = before,
    now: unknown = after;
  for (const key of keys) {
    if (!isObject(old) || !isObject(now)) return;
    const previous = old,
      current = now,
      value = JSON.stringify(previous[key]);
    let next = key;
    if (!Object.hasOwn(current, key)) {
      const same = (from: Record<string, unknown>, other: Record<string, unknown>) =>
        Object.keys(from).filter(
          (item) => !Object.hasOwn(other, item) && JSON.stringify(from[item]) === value,
        );
      const added = same(current, previous);
      if (added.length !== 1 || same(previous, current).length !== 1) return;
      next = added[0];
    }
    path.push(next);
    old = previous[key];
    now = current[next];
  }
  const renamed = path.join('.');
  return path.every(linkable) && propertyValue(after, renamed) === now ? renamed : null;
}

const linkable = (name: string) => !!name.trim() && !/[[\]|#]/.test(name);

/** Every property that a link can name, with its value. */
export function propertyNames(properties: unknown, parent = ''): { name: string; text: string }[] {
  if (!isObject(properties)) return [];
  return Object.entries(properties).flatMap(([key, value]) => {
    const name = parent + key,
      text = propertyText(value);
    if (!text && isObject(value)) return propertyNames(value, `${name}.`);
    return !linkable(name) ? [] : [{ name, text: text?.join(', ') ?? '' }];
  });
}
