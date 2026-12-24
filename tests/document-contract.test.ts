import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { NumberingRegistry } from '../src/core/registry';
import { analyze, nativeSource, nativeHtml, nativeRender, analyzeCitations } from './native-source';
import { RenderBinding } from '../src/document/binding';
import { presentReading } from '../src/app/reading';
import { projectDocument, sourceOffset } from '../src/document/projection';
import { DocumentService } from '../src/document/service';
import {
  completionTrigger,
  completionCandidates,
  completionEdit,
  completionAllowed,
} from '../src/features/completion/completion';
import { revisionEdits } from '../src/features/revisions/editing';
import { documentCitations } from '../src/features/citations/order';
import { copyWithFootnotes, pasteWithFootnotes } from '../src/features/footnotes/clipboard-text';
import { footnoteAt, renameFootnote } from '../src/features/footnotes/rename-text';
import { footnoteJump, renumberFootnotes } from '../src/features/footnotes/numbering-text';
import { insertBlock } from '../src/view/insert';
import { extractionFootnotes, mergeFootnoteIds } from '../src/features/footnotes/extraction';
import { crossReferenceAt, renameCrossReference } from '../src/features/references/rename-text';

const registry = new NumberingRegistry();

test('cross-reference rename edits direct IDs and exact keys across native blocks', () => {
  const read = (text: string) => analyze(text, registry);
  for (const [kind, target] of [
    ['sec', '{#sec:old}\n## Methods'],
    ['fig', '![Caption](diagram.png){#fig:old}'],
    ['fig', '::: {#fig:old}\n\n![A](a.png)\n\n![B](b.png)\n\nCaption\n\n:::'],
    ['tbl', '| A |\n| --- |\n| B |\n\nTable: Caption {#tbl:old}'],
    ['eq', '$$\nx = 1\n$$\n{#eq:old}'],
    ['lst', '```{.js #lst:old caption="Code"}\nconsole.log(1);\n```'],
    ['sec', '{: id="sec:old" }\n## Methods'],
  ]) {
    const id = kind + ':old';
    const next = kind + ':new';
    const literal = '`[@' + id + ']`';
    const cluster = '[@' + id + '; see -@{' + id + '}, 2; @' + kind + ':missing]';
    const source = target + '\n\n' + cluster + ' ' + literal + '.';
    const model = read(source);
    assert.equal(crossReferenceAt(model, source.indexOf(id) + 2)?.id, id, target);
    assert.equal(crossReferenceAt(model, source.indexOf('@' + id) + 2)?.id, id, target);
    assert.equal(crossReferenceAt(model, source.lastIndexOf(id) + 2), undefined);
    assert.ok('error' in renameCrossReference(model, id, kind + ':missing', read));
    const plan = renameCrossReference(model, id, next, read);
    assert.ok('changes' in plan, target + ' ' + JSON.stringify(plan));
    assert.equal(plan.changes.length, 3);
    assert.equal(
      plan.changes.reduceRight(
        (text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to),
        source,
      ),
      target.replace(id, next) + '\n\n' + cluster.replaceAll(id, next) + ' ' + literal + '.',
    );
  }
});

test('cross-reference rename keeps the capital letter of `@Fig:id`', () => {
  const read = (text: string) => analyze(text, registry);
  const plan = renameCrossReference(
    read('![A](a.png){#fig:old}\n\n@Fig:old and @fig:old.'),
    'fig:old',
    'fig:new',
    read,
  );
  assert.ok('changes' in plan, JSON.stringify(plan));
  assert.deepEqual(
    plan.changes.map((edit) => edit.text),
    ['fig:new', 'Fig:new', 'fig:new'],
  );
});

test('footnote rename and completion share exact native IDs and preserve literal source', () => {
  const read = (text: string) => analyze(text, registry);
  const source = 'Use [^old] and `[^old]`.\n\n> [^Old]: First note.\n\n[^other]: See [^old].';
  const model = read(source);
  const found = footnoteAt(model, source.indexOf('[^old]') + 3);
  assert.equal(found?.id, 'old');
  assert.equal(footnoteAt(model, source.indexOf('[^Old]') + 3)?.id, 'old');
  assert.equal(footnoteAt(model, source.indexOf('`[^old]`') + 3), undefined);
  assert.ok('error' in renameFootnote(model, 'old', 'OTHER', read));
  assert.ok('error' in renameFootnote(model, 'old', 'bad]name', read));
  assert.ok('error' in renameFootnote(read('[^old]: One.\n\n[^old]: Two.'), 'old', 'new', read));
  const renamed = renameFootnote(model, 'old', 'নোট', read);
  assert.ok('changes' in renamed);
  const updated = renamed.changes.reduceRight(
    (text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to),
    source,
  );
  assert.equal(
    updated,
    'Use [^নোট] and `[^old]`.\n\n> [^নোট]: First note.\n\n[^other]: See [^নোট].',
  );
  const line = 'Paragraph [^olZZ] then [other]';
  const cursor = 'Paragraph [^ol'.length;
  const trigger = completionTrigger(line.slice(0, cursor))!;
  const [candidate] = completionCandidates(trigger, model, (text) =>
    text.toLowerCase().startsWith('ol') ? 0 : undefined,
  );
  assert.equal(candidate.insert, 'Old');
  const edit = completionEdit(line, cursor, trigger, candidate);
  assert.equal(
    line.slice(0, edit.from) + edit.text + line.slice(edit.to),
    'Paragraph [^Old] then [other]',
  );
  assert.equal(completionAllowed(model, source.indexOf('[^Old]') + 4, trigger), false);
});

test('footnote paste renames collisions and preserves literal markers and dependencies', () => {
  const read = (text: string) => analyze(text, registry);
  const destination = 'Existing[^1].\n\n[^1]: Earlier.';
  const clipboard = 'New[^1] and `[^1]`.\n\n[^1]: References [^child].\n\n[^child]: Nested.';
  const plan = pasteWithFootnotes(read, destination, { from: 0, to: 0 }, clipboard);
  assert.ok(plan);
  assert.equal(plan.edits[0].text, 'New[^2] and `[^1]`.');
  assert.equal(plan.edits[1].text, '\n\n[^2]: References [^child].\n\n[^child]: Nested.');
  const blocked = '```js\nconst x = 1;\n```';
  assert.equal(pasteWithFootnotes(read, blocked, { from: 7, to: 7 }, clipboard), undefined);
});

test('extraction preserves transitive shared definitions and scopes collisions to incoming IDs', () => {
  const read = (text: string) => analyze(text, registry);
  const selected = 'Move [^1] and `[^1]`.\n\n[^1]: A [^3].\n\n[^3]: B [^child].';
  const model = read(selected + '\n\nKeep [^outside].\n\n[^outside]: See [^1].\n\n[^child]: C.');
  const plan = extractionFootnotes(model, { from: 0, to: selected.length });
  assert.deepEqual(
    plan.carried.map(({ id }) => id),
    ['1', '3', 'child'],
  );
  assert.deepEqual(
    plan.retained.map(({ id }) => id),
    ['1', '3'],
  );
  assert.throws(
    () => extractionFootnotes(model, { from: 0, to: selected.length - 1 }),
    /complete footnote/,
  );
  const incoming = read(selected + '\n\n[^child]: C.');
  const destination = read('Existing [^1] and [^2].\n\n[^1]: Unrelated.');
  const merged = mergeFootnoteIds(incoming, destination);
  assert.equal(
    merged.text,
    selected.replace('Move [^1]', 'Move [^4]').replace('[^1]:', '[^4]:') + '\n\n[^child]: C.',
  );
  assert.deepEqual(
    [...merged.definitions],
    [
      ['4', 1],
      ['3', 1],
      ['child', 1],
    ],
  );
});

test('footnote clipboard carries a quoted definition for callout and table references', () => {
  const read = (text: string) => analyze(text, registry);
  const selected =
    '> [!note]\n> Callout[^note]. Also ^[inline].\n\n| Cell |\n| --- |\n| Table[^note] |';
  const source =
    selected +
    '\n\n> [^note]: First paragraph.[^child]\n>\n>     Second paragraph.\n\n[^child]: Dependency.';
  const copy = copyWithFootnotes(read(source), 0, selected.length);
  assert.equal(
    copy,
    selected +
      '\n\n[^note]: First paragraph.[^child]\n\n    Second paragraph.\n\n[^child]: Dependency.',
  );
  const destination =
    '\n\nExisting[^note] and [^child].\n\n[^note]: Different.\n\n[^child]: Different child.';
  const plan = pasteWithFootnotes(read, destination, { from: 0, to: 0 }, copy);
  assert.ok(plan);
  assert.equal(plan.edits[0].text, selected.replaceAll('[^note]', '[^note-2]'));
  assert.equal(
    plan.edits[1].text,
    '\n\n[^note-2]: First paragraph.[^child-2]\n\n    Second paragraph.\n\n[^child-2]: Dependency.',
  );
});

test('localized markers keep native ordinals, repeat occurrences, and exact UTF-16 ranges', () => {
  const source =
    '\uFEFF---\r\nlang: ar-u-nu-arab\r\n---\r\n\r\n# عربي\r\n\r\n7. الأول ﷺ[^named]\r\n8. الثاني 🌒^[Inline]\r\n\r\nAgain[^named].\r\n\r\n[^named]: Definition.';
  const model = analyze(source, registry);
  assert.deepEqual(
    model.lists[0].items.map((item) => item.ordinal),
    [7, 8],
  );
  assert.equal(model.lists[0].context.system, 'arab');
  assert.deepEqual(
    model.footnotes.map((note) => note.ordinal),
    [1, 2],
  );
  assert.deepEqual(
    model.footnotes[0].references.map((ref) => ref.occurrence),
    [0, 1],
  );
  for (const note of model.footnotes)
    for (const ref of note.references)
      assert.equal(source.slice(ref.from, ref.to), ref.inline ? '^[Inline]' : '[^named]');
  const dom = new JSDOM('<article>' + nativeHtml(source) + '</article>');
  try {
    const root = dom.window.document.querySelector('article')!;
    const before = root.innerHTML;
    const patch = presentReading(root, new RenderBinding(model), registry);
    const list = root.querySelector<HTMLOListElement>('ol')!;
    assert.equal(list.dataset.extendedMarkdownSystem, 'arab');
    assert.match(list.style.listStyleType, /^extended-markdown-n-arab-/);
    assert.equal(list.querySelector<HTMLElement>('li')!.style.listStyleType, '');
    assert.equal(root.querySelectorAll('.footnote-backref').length, 3);
    patch.restore();
    assert.equal(root.innerHTML, before);
    const item = list.querySelector<HTMLElement>('li')!;
    item.style.listStyleType = 'decimal';
    const override = presentReading(root, new RenderBinding(model), registry);
    assert.equal(item.style.listStyleType, list.style.listStyleType);
    override.restore();
    assert.equal(item.style.listStyleType, 'decimal');
  } finally {
    dom.window.close();
  }
});

test('ordinary Latin lists keep the browser counter and the native starting value', () => {
  const source = '5. First\n9. Second';
  const model = analyze(source, registry);
  const dom = new JSDOM('<article>' + nativeHtml(source) + '</article>');
  try {
    const root = dom.window.document.querySelector('article')!;
    const patch = presentReading(root, new RenderBinding(model), registry);
    const list = root.querySelector('ol')!;
    assert.equal(dom.window.getComputedStyle(list).listStyleType, 'decimal');
    assert.equal(list.start, 5);
    assert.equal(root.querySelector('style[data-extended-markdown-styles]'), null);
    patch.restore();
  } finally {
    dom.window.close();
  }
});

test('section projection keeps external definitions and maps local reference offsets back to source', () => {
  const source =
    'First[^old].\n\n::: {lang=fa}\n\n# Part\n\nSecond[^new].\n\n:::\n\n[^old]: Previous.\n[^new]: Target.';
  const model = analyze(source, registry);
  const from = source.indexOf('# Part'),
    to = source.indexOf('\n\n:::', from);
  const projection = projectDocument(model, from, to, true)!;
  assert.match(projection.source, /\[\^new\]: Target/);
  assert.doesNotMatch(projection.source, /Previous/);
  const local = analyze(projection.source, registry);
  const binding = new RenderBinding(model, local, projection);
  assert.equal(binding.footnote(1)?.ordinal, 2);
  const ref = local.footnotes[0].references[0];
  assert.equal(sourceOffset(projection, ref.from), source.indexOf('[^new]'));
  assert.equal(binding.reference(1, 0)?.reference.from, source.indexOf('[^new]'));
});

test('resource invalidation rejects stale analyses without disturbing another note', async () => {
  const queued = new Map<string, ((value: ReturnType<typeof nativeSource>) => void)[]>();
  const service = new DocumentService(registry, {
    analyze: nativeSource,
    prepare: (source) =>
      new Promise((resolve) => {
        const queue = queued.get(source) ?? [];
        queue.push(resolve);
        queued.set(source, queue);
      }),
  });
  const a = 'First note.',
    b = 'Other note.';
  const obsolete = service.prepare(a),
    other = service.prepare(b);
  assert.strictEqual(service.prepare(b), other);
  service.invalidate((source) => source === a);
  const current = service.prepare(a);
  queued.get(a)![1](nativeSource(a));
  queued.get(a)![0](nativeSource(a));
  queued.get(b)![0](nativeSource(b));
  assert.notStrictEqual(await obsolete, await current);
  assert.strictEqual(service.analyze(a), await current);
  assert.strictEqual(service.analyze(b), await other);
});

test('preview signatures change for edited dependencies and reuse an unchanged compiled block', () => {
  let compiled = 0;
  const service = new DocumentService(registry, {
    analyze: nativeSource,
    render(source, node) {
      compiled++;
      return nativeRender(source, node);
    },
  });
  const source = '![Caption[^note]](pic.png)\n\n[^note]: First text.\n\nStable prose.';
  const a = service.analyze(source),
    b = service.analyze(source.replace('First text', 'Other text'));
  assert.notEqual(a.blocks[0].signature, b.blocks[0].signature);
  assert.equal(
    a.blocks[0].signature,
    service.analyze(source.replace('Stable prose', 'Changed prose')).blocks[0].signature,
  );
  const mark = a.blocks[0].markup;
  assert.strictEqual(service.renderBlock(a, mark), service.renderBlock(a, mark));
  assert.equal(compiled, 1);
});

test('analysis retains preview roots and external definitions without storing ordinary prose twice', () => {
  const source =
    '# Heading\n\nUnique plain paragraph.\n\n![Figure[^n]](pic.png)\n\n[^n]: Definition text.';
  const syntax = nativeSource(source);
  assert.deepEqual(
    Array.from(syntax.tree.children ?? [], (node) => node.type),
    ['paragraph', 'footnoteDefinition'],
  );
  assert.doesNotMatch(JSON.stringify(syntax.tree), /Unique plain paragraph/);
  assert.match(JSON.stringify(syntax.document.root), /Unique plain paragraph/);
  const service = new DocumentService(registry, { analyze: nativeSource, render: nativeRender });
  const model = service.analyze(source);
  const preview = service.renderBlock(model, model.blocks[0].markup);
  assert.equal(model.blocks[0].markup.previewAfter, true);
  assert.match(preview.html, /<div\b[^>]*\bclass="extended-markdown-editor-caption"/);
  assert.match(preview.html, /Definition text/);
  const ordinary = nativeSource('Reference[^n].\n\n[^n]: Definition.');
  assert.equal(ordinary.tree.children?.length, 0);
  assert.match(JSON.stringify(ordinary.document.root), /Definition/);
});

test('completion combines semantic sources, preserves surrounding text, and skips literal syntax', () => {
  const source =
    '---\nflag: false\nnested: {name: A}\n---\n![Map](map.svg){#fig:map}\n\n(@line) Text.\n\n`(@li`';
  const model = analyze(source, registry);
  for (const [prefix, label] of [
    ['[@fig:m', 'fig:map'],
    ['@book', 'book2024'],
    ['See (@li', 'line'],
    ['{dir="r', 'rtl'],
  ]) {
    const trigger = completionTrigger(prefix)!;
    assert.ok(
      completionCandidates(
        trigger,
        model,
        (text) => (text.toLowerCase().includes(trigger.query.toLowerCase()) ? 0 : undefined),
        [{ id: 'book2024', type: 'book' }],
      ).some((item) => item.label === label),
      prefix,
    );
  }
  const marker = '(@li',
    trigger = completionTrigger(marker)!;
  assert.equal(
    completionAllowed(model, source.lastIndexOf(marker) + marker.length, trigger),
    false,
  );
  const line = '[@fig:ma, p. 4]',
    cursor = line.indexOf(','),
    ref = completionTrigger(line.slice(0, cursor))!;
  const item = completionCandidates(ref, model, (text) =>
    text.includes(ref.query) ? 0 : undefined,
  )[0];
  const edit = completionEdit(line, cursor, ref, item);
  assert.equal(line.slice(0, edit.from) + edit.text + line.slice(edit.to), '[@fig:map, p. 4]');
});

test('native note positions drive citation order across definitions and inline notes', () => {
  const source =
    'One[^first]. Two [@beta]. Three^[Named [@gamma]].\n\n[^first]: Starts with [@alpha].';
  const model = analyzeCitations(source, {
    noteStyle: true,
    identifiers: ['alpha', 'beta', 'gamma'],
    terms: {},
  });
  assert.deepEqual(
    documentCitations(model).map((request) => [request.items[0].id, request.note]),
    [
      ['alpha', 1],
      ['beta', 2],
      ['gamma', 3],
    ],
  );
});

test('revision edits affect only native recognized source ranges', () => {
  const source = 'One {~~old~>new~~}. `{++literal++}`';
  const model = analyze(source, registry);
  const [change, ...others] = revisionEdits(source, model.markup, 'accept');
  assert.equal(others.length, 0);
  assert.equal(source.slice(change.from, change.to), '{~~old~>new~~}');
  assert.equal(
    source.slice(0, change.from) + change.insert + source.slice(change.to),
    'One new. `{++literal++}`',
  );
});

const edited = (source: string, edits: readonly { from: number; to: number; text: string }[]) =>
  [...edits]
    .sort((a, b) => b.from - a.from)
    .reduce((text, { from, to, text: now }) => text.slice(0, from) + now + text.slice(to), source);

test('Renumber footnotes gives each numbered footnote the number readers see', () => {
  const read = (source: string) => analyze(source, new NumberingRegistry());
  const renumber = (source: string) => {
    const plan = renumberFootnotes(read(source), read);
    return 'error' in plan ? plan.error : edited(source, plan.changes);
  };
  assert.equal(
    renumber(
      'A[^7] b[^name] c^[inline] d[^2] e[^7].\n\n`[^2]`\n\n[^2]: Two.\n[^name]: Name.\n[^7]: Seven, see[^2].\n[^9]: Unused.',
    ),
    'A[^1] b[^name] c^[inline] d[^4] e[^1].\n\n`[^2]`\n\n[^4]: Two.\n[^name]: Name.\n[^1]: Seven, see[^4].\n[^5]: Unused.',
  );
  assert.equal(renumber('A[^2].\n\n[^2]: One.\n[^2]: Two.'), 'Footnote 2 has more than one text.');
  assert.equal(renumber('A[^1].\n\n[^1]: One.'), 'A[^1].\n\n[^1]: One.');
});

test('Jump goes from a footnote reference to its text and back', () => {
  const source = 'A[^a] and[^missing].\n\nPlain.\n\n[^a]:   Text.\n    More.';
  const model = analyze(source, new NumberingRegistry());
  assert.equal(footnoteJump(model, source.indexOf('[^a]') + 4), source.indexOf('Text.'));
  assert.equal(footnoteJump(model, source.indexOf('More')), source.indexOf('[^a]'));
  assert.equal(footnoteJump(model, source.indexOf('[^missing]') + 2), undefined);
  assert.equal(footnoteJump(model, source.indexOf('Plain')), undefined);
});

test('An inserted block gets its own lines and never splits what is there', () => {
  const insert = (marked: string) => {
    const offset = marked.indexOf('|'),
      source = marked.replace('|', '');
    const { edits, cursor } = insertBlock(analyze(source, new NumberingRegistry()), offset, 'X');
    const result = edited(source, edits);
    return result.slice(0, cursor) + '|' + result.slice(cursor);
  };
  for (const [before, after] of [
    ['|', 'X|'],
    ['One|\ntwo\n\nthree', 'One\ntwo\n\nX|\n\nthree'],
    ['One\n|\ntwo', 'One\n\nX|\n\ntwo'],
    ['One\n\n|\n\ntwo', 'One\n\nX|\n\ntwo'],
    ['|One\n', 'One\n\nX|\n'],
    ['```\na|\n\nb\n```\n\nend', '```\na\n\nb\n```\n\nX|\n\nend'],
    ['---\nti|tle: a\n---\nText', '---\ntitle: a\n---\n\nX|\n\nText'],
  ])
    assert.equal(insert(before), after);
});
