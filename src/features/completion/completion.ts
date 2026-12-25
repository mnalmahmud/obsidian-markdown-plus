import type { DocumentModel } from '../../core/types';
import { textAttributes } from '../../document/attributes';
import { emoji } from '../../document/emoji';
import { referenceKind, referenceKinds } from '../../document/references';

export interface CompletionTrigger {
  family: 'references' | 'examples' | 'attributes' | 'emoji';
  from: number;
  query: string;
  attribute?: string;
  quote?: string;
  classes?: boolean;
}
export interface Completion {
  family: CompletionTrigger['family'];
  label: string;
  insert: string;
  description: string;
}
const plainKey = /^[\p{L}\p{N}_]+(?:[:.#$%&+?<>~/-][\p{L}\p{N}_]+)*$/u;
const classes = [
  'align-left',
  'align-right',
  'align-center',
  'align-justify',
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'pink',
  'spoiler',
  'underline',
  'smallcaps',
  'columns',
  'column',
  'panel-tabset',
  'unnumbered',
  'unlisted',
  'no_toc',
  'fold',
  'numberLines',
  'lineAnchors',
];
const values: Record<string, readonly string[]> = {
  dir: ['ltr', 'rtl', 'auto'],
  width: ['50%', '100%', '10rem'],
  number: ['1'],
  'layout-ncol': ['2', '3'],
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
export function completionTrigger(line: string): CompletionTrigger | undefined {
  if (line.lastIndexOf('[[') > line.lastIndexOf(']]')) return;
  const example = /\(@([\p{L}\p{N}_-]*)$/u.exec(line);
  if (example && !escaped(line, example.index))
    return { family: 'examples', query: example[1], from: line.length - example[1].length };
  const emojiName = /(?:^|[^\p{L}\p{N}:{\\]):([a-z\d_+-]{2,})$/u.exec(line);
  if (emojiName)
    return { family: 'emoji', query: emojiName[1], from: line.length - emojiName[1].length };
  const reference = /(-?@)(\{[^{}\r\n]*|[\p{L}\p{N}_:.#$%&+?<>~/-]*)$/u.exec(line);
  if (
    reference &&
    !escaped(line, reference.index) &&
    (reference.index === 0 || !/[\p{L}\p{N}_/@]/u.test(line[reference.index - 1]))
  )
    return { family: 'references', query: reference[2], from: line.length - reference[2].length };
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
  if (brace < 0 || line[brace + 1] === ':') return;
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
    };
  }
  if (quoted) return;
  const token = /(?:^|\s)([.\w-]*)$/.exec(body);
  if (!token) return;
  const query = token[1];
  return {
    family: 'attributes',
    query,
    from: line.length - query.length,
    classes: query.startsWith('.'),
  };
}

export function completionAllowed(
  model: DocumentModel,
  offset: number,
  trigger: CompletionTrigger,
): boolean {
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
  match: (text: string) => number | undefined,
  bibliography: readonly { id: unknown; title?: unknown }[] = [],
): Completion[] {
  const result: Completion[] = [];
  const add = (label: string, description: string, insert = label) =>
    result.push({ family: trigger.family, label, description, insert });
  if (trigger.family === 'references') {
    // Obsidian itself suggests block IDs, after `[[#^`.
    for (const target of [...(model.targets?.values() ?? [])].filter(({ id }) => referenceKind(id)))
      add(target.id, [referenceKinds[target.kind], target.caption].filter(Boolean).join(' · '));
    for (const item of bibliography)
      if (!model.targets?.has(String(item.id)))
        add(String(item.id), String(item.title ?? 'Citation'));
  } else if (trigger.family === 'emoji') {
    for (const [name, text] of Object.entries(emoji)) add(name, text, name + ':');
  } else if (trigger.family === 'examples') {
    for (const [name, example] of model.examples) add(name, `Example ${example.ordinal}`);
  } else {
    const usedClasses = new Set(classes);
    const languages = new Set<string>(model.metadata.lang ? [model.metadata.lang] : []);
    for (const mark of model.markup) {
      for (const name of mark.attributes.className?.split(/\s+/) ?? [])
        if (name && !name.startsWith('markdown-plus-')) usedClasses.add(name);
      if (mark.attributes.lang) languages.add(mark.attributes.lang);
    }
    if (trigger.classes || trigger.attribute === 'class') {
      for (const name of usedClasses) add((trigger.classes ? '.' : '') + name, 'CSS class');
    } else if (trigger.attribute) {
      for (const value of trigger.attribute === 'lang' || trigger.attribute === 'hreflang'
        ? languages
        : (values[trigger.attribute] ?? []))
        add(value, trigger.attribute);
    } else {
      for (const name of new Set([
        ...textAttributes,
        'class',
        'id',
        'dir',
        'width',
        'startFrom',
        'emphasize-lines',
        'layout-ncol',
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
    } else to += /^[\p{L}\p{N}_]*(?:[:.#$%&+?<>~/-][\p{L}\p{N}_]+)*/u.exec(tail)![0].length;
    if (trigger.query.startsWith('{') || !plainKey.test(text)) text = '{' + text + '}';
    const before = line.slice(0, trigger.from);
    if (to === line.length && before.lastIndexOf('[') > before.lastIndexOf(']')) {
      caret = trigger.from + text.length;
      text += ']';
    }
  } else if (trigger.family === 'emoji') to += /^[a-z\d_+-]*:?/.exec(tail)![0].length;
  else if (trigger.family !== 'attributes') {
    const at = tail.indexOf(')');
    to += at >= 0 ? at : /^[\p{L}\p{M}\p{N}_-]*/u.exec(tail)![0].length;
    if (at < 0) text += ')';
  } else if (trigger.attribute) {
    if (trigger.quote && !['class', 'rel'].includes(trigger.attribute)) {
      while (to < line.length && line[to] !== trigger.quote && line[to] !== '}')
        to += line[to] === '\\' && to + 1 < line.length ? 2 : 1;
    } else to += /^[^\s}"']*/.exec(tail)![0].length;
    if (trigger.quote) {
      text = text.replaceAll('\\', '\\\\').replaceAll(trigger.quote, '\\' + trigger.quote);
      if (line[to] !== trigger.quote) text += trigger.quote;
    }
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
