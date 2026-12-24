export type Attributes = Readonly<Record<string, string>>;
export interface AttributeList {
  kramdown: boolean;
  /** A list marked `{:toc}` or `{:footnotes}` is replaced by the generated one. */
  attributes: Record<string, string>;
  ignored: string[];
  operations: { name: string; value: string; append?: boolean }[];
}

export function mergeAttributes(target: Record<string, string>, source: Attributes): void {
  for (const [name, value] of Object.entries(source))
    target[name] =
      name === 'class'
        ? [
            ...new Set(
              [...(target.class?.split(/\s+/) ?? []), ...value.split(/\s+/)].filter(Boolean),
            ),
          ].join(' ')
        : value;
}

/** The shared Pandoc/kramdown attribute grammar. Resolution and DOM policy are separate. */
export function parseAttributeList(
  source: string,
  onId?: (from: number, to: number) => void,
): AttributeList | undefined {
  if (source[0] !== '{' || attributeEnd(source) !== source.length) return;
  let rest = source.slice(1, -1);
  const kramdown = rest.startsWith(':');
  if (kramdown) {
    rest = rest.slice(1);
    if (rest === ':')
      rest = ''; // kramdown's empty span separator.
    else if (/^(?:[\w-]*:|\/)/.test(rest)) return;
  }
  rest = rest.trimStart();
  if (!rest && !kramdown) return;
  const attributes: Record<string, string> = Object.create(null),
    operations: AttributeList['operations'] = [],
    ignored: string[] = [];
  while (rest) {
    if (!kramdown && /^(?:-)(?:\s|$)/.test(rest)) {
      mergeAttributes(attributes, { class: 'unnumbered' });
      operations.push({ name: 'class', value: 'unnumbered', append: true });
      rest = rest.slice(1).trimStart();
      continue;
    }
    const match =
      /^(?:([#.])([^\s{}]+)|([\w:-]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s"'=<>`{}]+)))(?=\s|$)/.exec(
        rest,
      );
    if (!match) {
      // A bare word is a kramdown feature that this plugin does not have; keep it visible.
      if (!kramdown || /^\w[\w-]*(?=\s|$)/.test(rest)) return;
      const invalid = /^\S+/.exec(rest)![0];
      ignored.push(invalid);
      rest = rest.slice(invalid.length).trimStart();
      continue;
    }
    if (match[1] === '#') {
      if (kramdown && !/^[a-z][\w:-]*$/i.test(match[2])) return;
      attributes.id = match[2];
      const end = source.length - 1 - rest.length + match[0].length;
      onId?.(end - match[2].length, end);
      operations.push({ name: 'id', value: match[2] });
    } else if (match[1] === '.') {
      if (kramdown && /[.#]/.test(match[2])) return;
      mergeAttributes(attributes, { class: match[2] });
      operations.push({ name: 'class', value: match[2], append: true });
    } else {
      if (kramdown && (match[6] !== undefined || !/^[\w][\w-]*$/.test(match[3]))) return;
      attributes[match[3]] = (match[4] ?? match[5] ?? match[6]).replace(/\\([\\"'{}])/g, '$1');
      if (match[3] === 'id' && onId) {
        const raw = match[4] ?? match[5] ?? match[6];
        const end =
          source.length - 1 - rest.length + match[0].length - Number(match[6] === undefined);
        onId(end - raw.length, end);
      }
      operations.push({ name: match[3], value: attributes[match[3]] });
    }
    rest = rest.slice(match[0].length).trimStart();
  }
  return { kramdown, attributes, operations, ignored };
}

function applyOperations(target: Record<string, string>, operations: AttributeList['operations']) {
  for (const operation of operations) {
    if (operation.append) mergeAttributes(target, { [operation.name]: operation.value });
    else target[operation.name] = operation.value;
  }
}

export function parseAttributes(source: string): Attributes | undefined {
  return parseAttributeList(source)?.attributes;
}

/** Merge the attribute lists written for one element; `sequential` lists each add to the last. */
export function resolveAttributes(sources: readonly string[], sequential = false): Attributes {
  const result: Record<string, string> = Object.create(null);
  for (const source of sources) {
    const list = parseAttributeList(source);
    if (!list) continue;
    if (sequential && sources.length > 1) mergeAttributes(result, resolveAttributes([source]));
    else applyOperations(result, list.operations);
  }
  return result;
}

/** Text attributes shared by validation and editor completion. */
export const textAttributes = [
  'lang',
  'title',
  'caption',
  'filename',
  'label',
  'hidden',
  'role',
  'rel',
  'hreflang',
] as const;

/** Names that could run code, load something or change the page's style. */
const unsafeAttribute =
  /^(?:on.*|style|src|srcset|srcdoc|href|action|formaction|data-.*|xmlns.*)$/i;
const checkedAttributes = [
  'dir',
  'width',
  'startFrom',
  'layout-ncol',
  'emphasize-lines',
  'number',
  'id',
];
export const unknownAttribute = (name: string) =>
  name !== 'class' &&
  !(textAttributes as readonly string[]).includes(name) &&
  !checkedAttributes.includes(name) &&
  !/^aria-[a-z-]+$/.test(name) &&
  !unsafeAttribute.test(name);

/**
 * Never expose event handlers, CSS source, URL overrides or internal identities. A name this
 * plugin does not know is left out, unless the list has nothing else: that may be ordinary text.
 */
export function safeAttributes(
  attributes: Attributes,
  allowId = false,
): Record<string, string> | undefined {
  const result: Record<string, string> = Object.create(null);
  for (const [name, value] of Object.entries(attributes)) {
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return;
    if (name === 'class') result.className = value;
    else if ((textAttributes as readonly string[]).includes(name)) result[name] = value;
    else if (name === 'dir' && ['ltr', 'rtl', 'auto'].includes(value)) result.dir = value;
    else if (
      name === 'width' &&
      /^(?:100|[1-9]?[0-9](?:\.[0-9]+)?)%$|^(?:[0-9]+(?:\.[0-9]+)?)(?:px|em|rem|vw|ch)$/.test(value)
    )
      result.width = value;
    else if (name === 'startFrom' && /^\d{1,7}$/.test(value) && Number(value) > 0)
      result[name] = value;
    else if (name === 'layout-ncol' && /^(?:[1-9]|1[0-2])$/.test(value)) result[name] = value;
    else if (
      name === 'emphasize-lines' &&
      /^\d{1,7}(?:-\d{1,7})?(?:\s*,\s*\d{1,7}(?:-\d{1,7})?)*$/.test(value)
    )
      result[name] = value;
    else if (name === 'number' && /^-?\d+$/.test(value) && Number.isSafeInteger(Number(value)))
      result.number = value;
    else if (name === 'id' && allowId && /^[^\s#]+$/.test(value)) result.id = value;
    else if (/^aria-[a-z-]+$/.test(name)) result[name] = value;
    else if (!unknownAttribute(name)) return;
  }
  if (Object.keys(attributes).length && !Object.keys(result).length) return;
  return result;
}

export function attributeEnd(source: string, from = 0): number | undefined {
  if (source[from] !== '{') return;
  let quote = '';
  for (let i = from + 1; i < source.length; i++) {
    const c = source[i];
    if (c === '\n' || (c === '\\' && source[i + 1] === '\n')) return;
    if (c === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '}') return i + 1;
    else if (c === '{' || c === '\n') return;
  }
}
