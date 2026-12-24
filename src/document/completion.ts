import type { DocumentModel } from '../core/types';
import type { FeatureFlags } from '../core/features';
import type { BibliographyItem } from '../features/citations/types';
import { textAttributes, parseAttributeList } from '../features/attributes/parse';
import { footnoteIdPrefix, validFootnoteId } from '../features/footnotes/rename-text';

export interface CompletionTrigger {
  family: 'references' | 'glossary' | 'examples' | 'properties' | 'attributes' | 'footnotes';
  from: number;
  query: string;
  attribute?: string;
  quote?: string;
  classes?: boolean;
  kramdown?: boolean;
}
export interface Completion {
  family: CompletionTrigger['family'];
  label: string;
  insert: string;
  description: string;
}
const plainKey = /^[\p{L}\p{N}_]+(?:[:.#$%&+?<>~\/-][\p{L}\p{N}_]+)*$/u;
const classes = [
  'align-left',
  'align-right',
  'align-center',
  'align-justify',
  'underline',
  'smallcaps',
  'columns',
  'column',
  'panel-tabset',
  'unnumbered',
  'unlisted',
  'no_toc',
  'numberLines',
  'lineAnchors',
];
const values: Record<string, readonly string[]> = {
  dir: ['ltr', 'rtl', 'auto'],
  width: ['50%', '100%', '10rem'],
  number: ['1'],
  startFrom: ['1'],
  role: ['note', 'group', 'doc-abstract', 'doc-bibliography'],
  hidden: ['hidden'],
  rel: ['noopener', 'noreferrer', 'nofollow'],
  'aria-hidden': ['true', 'false'],
};
const escaped = (line: string, at: number) => {
  let count = 0;
  while (line[--at] === '\\') count++;
  return count % 2 === 1;
};

/** Recognize only the unfinished token at the cursor; native source facts protect literals. */
export function completionTrigger(
  line: string,
  flags: FeatureFlags,
): CompletionTrigger | undefined {
  if (line.lastIndexOf('[[') > line.lastIndexOf(']]')) return;
  const opening = flags.footnotes ? line.lastIndexOf('[^') : -1;
  if (opening >= 0 && !escaped(line, opening)) {
    const query = line.slice(opening + 2);
    if (footnoteIdPrefix(query).length === query.length)
      return { family: 'footnotes', query, from: opening + 2 };
  }
  for (const [family, pattern, enabled] of [
    ['glossary', /\[\?([^\]\r\n()]*)$/, flags.glossaries],
    ['properties', /\[%([^\]\r\n]*)$/, flags.substitutions],
    ['examples', /\(@([\p{L}\p{N}_-]*)$/u, flags.exampleLists],
  ] as const) {
    const match = enabled && pattern.exec(line);
    if (match && !escaped(line, match.index))
      return { family, query: match[1], from: line.length - match[1].length };
  }
  if (flags.citations || flags.crossReferences) {
    const match = /(-?@)(\{[^{}\r\n]*|[\p{L}\p{N}_:.#$%&+?<>~\/-]*)$/u.exec(line);
    if (
      match &&
      !escaped(line, match.index) &&
      (match.index === 0 || !/[\p{L}\p{N}_/@]/u.test(line[match.index - 1]))
    )
      return { family: 'references', query: match[2], from: line.length - match[2].length };
  }
  if (!flags.attributes) return;
  let brace = -1,
    quoted = '';
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '\\') {
      i++;
      continue;
    }
    if (brace < 0) {
      if (char === '{') brace = i;
      continue;
    }
    if (quoted) {
      if (char === quoted) quoted = '';
    } else if (char === '"' || char === "'") quoted = char;
    else if (char === '}') brace = -1;
    else if (char === '{') return;
  }
  if (brace < 0) return;
  const body = line.slice(brace + 1),
    value = /([\w:-]+)\s*=\s*(?:"([^"\n]*)|'([^'\n]*)|([^\s"'=<>`{}]*))$/.exec(body);
  if (value) {
    const quote = value[2] !== undefined ? '"' : value[3] !== undefined ? "'" : undefined;
    let query = value[2] ?? value[3] ?? value[4];
    if (value[1] === 'class' || value[1] === 'rel') query = query.slice(query.search(/\S*$/));
    return {
      family: 'attributes',
      attribute: value[1],
      quote,
      query,
      from: line.length - query.length,
      kramdown: body.startsWith(':'),
    };
  }
  if (quoted) return;
  const token = /(?:^|\s|:)([.\w-]*)$/.exec(body);
  if (!token) return;
  const query = token[1];
  return {
    family: 'attributes',
    query,
    from: line.length - query.length,
    classes: query.startsWith('.'),
    kramdown: body.startsWith(':'),
  };
}

export function completionAllowed(
  model: DocumentModel,
  offset: number,
  trigger: CompletionTrigger,
): boolean {
  if (trigger.family === 'footnotes') {
    const tail = model.source.slice(offset);
    if (tail.startsWith(']:', footnoteIdPrefix(tail).length)) return false;
  }
  return !model.protectedRanges.some(
    (range) =>
      range.from <= offset &&
      range.to >= offset &&
      !(
        trigger.family === 'attributes' &&
        range.kind === 'code' &&
        /^(?:`{3,}|~{3,})[^\r\n]*\{[^\r\n]*$/.test(model.source.slice(range.from, offset))
      ),
  );
}

/** Candidates come from the same semantic index used for rendering and navigation. */
export function completionCandidates(
  trigger: CompletionTrigger,
  model: DocumentModel,
  flags: FeatureFlags,
  match: (text: string) => number | undefined,
  bibliography: readonly BibliographyItem[] = [],
): Completion[] {
  const result: Completion[] = [];
  const add = (label: string, description: string, insert = label) =>
    result.push({ family: trigger.family, label, description, insert });
  if (trigger.family === 'references') {
    if (flags.crossReferences)
      for (const target of model.targets?.values() ?? [])
        add(
          target.id,
          [
            { sec: 'Section', fig: 'Figure', tbl: 'Table', eq: 'Equation', lst: 'Listing' }[
              target.kind
            ],
            target.caption,
          ]
            .filter(Boolean)
            .join(' · '),
        );
    if (flags.citations)
      for (const item of bibliography)
        if (!flags.crossReferences || !model.targets?.has(String(item.id)))
          add(String(item.id), String(item.title ?? 'Citation'));
  } else if (trigger.family === 'footnotes') {
    for (const { marker, text, ambiguous } of model.definitions) {
      if (!marker || ambiguous) continue;
      const id = model.source.slice(marker.from, marker.to);
      if (validFootnoteId(id)) add(id, text);
    }
  } else if (trigger.family === 'glossary') {
    const definitions = model.glossaryDefinitions ?? [];
    const counts = new Map<string, number>();
    for (const definition of definitions)
      counts.set(definition.key, (counts.get(definition.key) ?? 0) + 1);
    for (const definition of definitions)
      if (counts.get(definition.key) === 1) add(definition.term, 'Glossary term');
  } else if (trigger.family === 'examples') {
    for (const [name, example] of model.examples) add(name, `Example ${example.ordinal}`);
  } else if (trigger.family === 'properties') {
    for (const [name, value] of Object.entries(model.properties))
      if (value === null || ['string', 'number', 'boolean'].includes(typeof value))
        add(name, value === null ? 'Empty text' : String(value));
  } else {
    const usedClasses = new Set(classes);
    const languages = new Set<string>(model.metadata.lang ? [model.metadata.lang] : []);
    for (const mark of model.markup) {
      for (const name of mark.attributes.className?.split(/\s+/) ?? [])
        if (name && !name.startsWith('extended-markdown-')) usedClasses.add(name);
      if (mark.attributes.lang) languages.add(mark.attributes.lang);
    }
    for (const span of model.attributeDefinitions ?? []) {
      const attributes = parseAttributeList(
        model.source.slice(span.from, span.to).trim(),
      )?.attributes;
      for (const name of attributes?.class?.split(/\s+/) ?? []) usedClasses.add(name);
      if (attributes?.lang) languages.add(attributes.lang);
    }
    if (trigger.classes || trigger.attribute === 'class') {
      for (const name of usedClasses) add((trigger.classes ? '.' : '') + name, 'CSS class');
    } else if (trigger.attribute) {
      for (const value of trigger.attribute === 'lang' || trigger.attribute === 'hreflang'
        ? languages
        : (values[trigger.attribute] ?? []))
        add(value, trigger.attribute);
    } else {
      for (const span of trigger.kramdown ? (model.attributeDefinitions ?? []) : []) {
        const name = /^\s*\{:([\w-]+):/.exec(model.source.slice(span.from, span.to))?.[1];
        if (name) add(name, 'Reusable attributes');
      }
      for (const name of new Set([
        ...textAttributes,
        'class',
        'id',
        'dir',
        'width',
        'startFrom',
        'number',
        'aria-label',
        'aria-describedby',
        'aria-hidden',
      ]))
        add(name, 'Attribute', name + '=""');
    }
  }
  const query = trigger.query.replace(/^\{/, '').toLowerCase();
  const seen = new Set<string>();
  return result
    .flatMap((item) => {
      const forbidden = trigger.family === 'references' ? /[\r\n{}]/ : /[\r\n{}\]]/;
      if (forbidden.test(item.label) || seen.has(item.insert)) return [];
      const label = item.label.toLowerCase();
      const prefix = label.startsWith(query);
      const score =
        !query || trigger.family === 'attributes'
          ? prefix
            ? 0
            : undefined
          : (match(item.label) ?? match(item.description));
      if (score === undefined) return [];
      seen.add(item.insert);
      return [{ item, prefix, score }];
    })
    .sort((a, b) => Number(b.prefix) - Number(a.prefix) || b.score - a.score)
    .slice(0, 100)
    .map(({ item }) => item);
}

/** One explicit replacement, preserving existing delimiters, suffixes and surrounding prose. */
export function completionEdit(
  line: string,
  cursor: number,
  trigger: CompletionTrigger,
  item: Completion,
) {
  let to = cursor,
    text = item.insert,
    caret: number | undefined;
  const tail = line.slice(cursor);
  if (trigger.family === 'references') {
    if (trigger.query.startsWith('{')) {
      const close = tail.indexOf('}');
      if (close >= 0) to += close + 1;
    } else to += /^[\p{L}\p{N}_]*(?:[:.#$%&+?<>~\/-][\p{L}\p{N}_]+)*/u.exec(tail)![0].length;
    if (trigger.query.startsWith('{') || !plainKey.test(text)) text = '{' + text + '}';
    const before = line.slice(0, trigger.from);
    if (to === line.length && before.lastIndexOf('[') > before.lastIndexOf(']')) {
      caret = trigger.from + text.length;
      text += ']';
    }
  } else if (trigger.family === 'footnotes') {
    to += footnoteIdPrefix(tail).length;
    const closed = line[to] === ']';
    if (!closed) text += ']';
    caret = trigger.from + text.length + Number(closed);
  } else if (trigger.family !== 'attributes') {
    const close = trigger.family === 'examples' ? ')' : ']';
    const at = tail.indexOf(close);
    to += at >= 0 ? at : /^[\p{L}\p{M}\p{N}_-]*/u.exec(tail)![0].length;
    if (at < 0) text += close;
  } else if (trigger.attribute) {
    if (trigger.quote && !['class', 'rel'].includes(trigger.attribute)) {
      while (to < line.length && line[to] !== trigger.quote && line[to] !== '}')
        to += line[to] === '\\' && to + 1 < line.length ? 2 : 1;
    } else to += /^[^\s}"']*/.exec(tail)![0].length;
    if (trigger.quote) {
      text = text.replaceAll('\\', '\\\\').replaceAll(trigger.quote, '\\' + trigger.quote);
      if (line[to] !== trigger.quote) text += trigger.quote;
    } else if (trigger.kramdown)
      text = '"' + text.replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
  } else {
    to += /^[.\w-]*/.exec(tail)![0].length;
    if (text.endsWith('=""')) {
      if (/^\s*=/.test(line.slice(to))) text = text.slice(0, -3);
      else caret = trigger.from + text.length - 1;
    }
  }
  if (trigger.family === 'attributes' && to === line.length) text += '}';
  return { from: trigger.from, to, text, caret };
}
