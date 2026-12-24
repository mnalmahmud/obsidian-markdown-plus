export type Attributes = Readonly<Record<string, string>>;
export interface AttributeList {
  definition?: string;
  kramdown: boolean;
  references: string[];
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
  let definition: string | undefined;
  if (kramdown) {
    rest = rest.slice(1);
    const name = /^([\w][\w-]*):/.exec(rest);
    if (name) {
      definition = name[1];
      rest = rest.slice(name[0].length);
    } else if (rest === ':')
      rest = ''; // kramdown's empty span separator.
    else if (rest.startsWith(':') || rest.startsWith('/')) return;
  }
  rest = rest.trimStart();
  if (!rest && !kramdown) return;
  const attributes: Record<string, string> = Object.create(null),
    references: string[] = [],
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
      /^(?:([#.])([^\s{}]+)|([\w:-]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s"'=<>`{}]+))|([\w][\w-]*))(?=\s|$)/.exec(
        rest,
      );
    if (!match) {
      if (!kramdown) return;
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
    } else if (match[7]) {
      if (!kramdown) return;
      references.push(match[7]);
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
  return { definition, kramdown, references, attributes, operations, ignored };
}

function applyOperations(target: Record<string, string>, operations: AttributeList['operations']) {
  for (const operation of operations) {
    if (operation.append) mergeAttributes(target, { [operation.name]: operation.value });
    else target[operation.name] = operation.value;
  }
}

/** Tokenizers can validate direct attributes before document-wide definitions are collected. */
export function parseAttributes(source: string): Attributes | undefined {
  return parseAttributeList(source)?.attributes;
}

/** Document-owned index; no definitions or caches cross a parse or an embedded document. */
export class AttributeResolver {
  private definitions = new Map<string, AttributeList>();
  private cache = new Map<string, Attributes>();
  private reported = new Set<string>();
  constructor(private report: (message: string) => void) {}
  has(name: string): boolean {
    return this.definitions.has(name);
  }
  private warn(message: string) {
    if (!this.reported.has(message)) {
      this.reported.add(message);
      this.report(message);
    }
  }
  define(list: AttributeList) {
    for (const token of list.ignored) this.warn(`Ignored attribute token: ${token}`);
    const name = list.definition!;
    const previous = this.definitions.get(name);
    if (!previous) this.definitions.set(name, list);
    else {
      previous.references.push(...list.references);
      previous.operations.push(...list.operations);
      applyOperations(previous.attributes, list.operations);
    }
  }
  resolve(sources: readonly string[], sequential = false): Attributes {
    if (sequential && sources.length > 1) {
      const result: Record<string, string> = Object.create(null);
      for (const source of sources) mergeAttributes(result, this.resolve([source]));
      return result;
    }
    const result: Record<string, string> = Object.create(null),
      direct: Record<string, string> = Object.create(null);
    for (const source of sources) {
      const list = parseAttributeList(source);
      if (!list) continue;
      for (const token of list.ignored) this.warn(`Ignored attribute token: ${token}`);
      for (const name of list.references) mergeAttributes(result, this.reference(name));
      applyOperations(direct, list.operations);
    }
    mergeAttributes(result, direct);
    return result;
  }
  private reference(name: string): Attributes {
    // An explicit stack supports long chains without exhausting the JavaScript call stack.
    const cached = this.cache.get(name);
    if (cached) return cached;
    const stack: {
        name: string;
        list: AttributeList;
        at: number;
        attributes: Record<string, string>;
      }[] = [],
      active = new Set<string>();
    const push = (key: string) => {
      const list = this.definitions.get(key);
      if (!list) {
        this.warn(`Missing attribute definition: ${key}`);
        return false;
      }
      active.add(key);
      stack.push({ name: key, list, at: 0, attributes: Object.create(null) });
      return true;
    };
    if (!push(name)) return {};
    while (stack.length) {
      const frame = stack.at(-1)!;
      if (frame.at < frame.list.references.length) {
        const ref = frame.list.references[frame.at++];
        if (active.has(ref)) {
          this.warn(`Circular attribute reference: ${frame.name} → ${ref}`);
          continue;
        }
        const known = this.cache.get(ref);
        if (known) mergeAttributes(frame.attributes, known);
        else push(ref);
      } else {
        mergeAttributes(frame.attributes, frame.list.attributes);
        this.cache.set(frame.name, frame.attributes);
        active.delete(frame.name);
        stack.pop();
        if (stack.length) mergeAttributes(stack.at(-1)!.attributes, frame.attributes);
        else return frame.attributes;
      }
    }
    return {};
  }
}

/** Text attributes shared by validation and editor completion. */
export const textAttributes = [
  'lang',
  'title',
  'caption',
  'label',
  'hidden',
  'role',
  'rel',
  'hreflang',
] as const;

/** Never expose event handlers, CSS source, URL overrides or internal identities. */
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
    else if (name === 'number' && /^-?\d+$/.test(value) && Number.isSafeInteger(Number(value)))
      result.number = value;
    else if (name === 'id' && allowId && /^[^\s#]+$/.test(value)) result.id = value;
    else if (/^aria-[a-z-]+$/.test(name)) result[name] = value;
    else return;
  }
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
