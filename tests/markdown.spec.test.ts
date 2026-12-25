import { test } from 'node:test';
import { EditorState } from '@codemirror/state';
import { cellNames, findCells, renamedCell, tableGrid } from '../src/features/embeds/table';
import { isRearranged } from '../src/features/embeds/renames';
import {
  propertyNames,
  propertyText,
  propertyValue,
  renamedProperty,
} from '../src/features/embeds/property';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { nativeHtml, analyze, analyzeAfter } from './native-source';
import { NumberingRegistry } from '../src/core/registry';
import { RenderBinding } from '../src/document/binding';
import { presentReading } from '../src/app/reading';

function renderSpec(source: string, presentation = false) {
  const root = new JSDOM(nativeHtml(source)).window.document.body;
  if (presentation) {
    const registry = new NumberingRegistry();
    // Obsidian marks an equation when its math library has drawn it.
    root.querySelectorAll('.math').forEach((math) => math.classList.add('is-loaded'));
    presentReading(root, new RenderBinding(analyze(source, registry)), registry);
  }
  return root;
}

type Rule = {
  spec: string;
  name: string;
  source: string;
  text: Record<string, string[]>;
  attributes?: Record<string, Record<string, string>>;
  presentation?: boolean;
};

const pandoc = 'https://pandoc.org/MANUAL.html';
const mmd = 'https://fletcher.github.io/MultiMarkdown-6/MMD_Users_Guide.pdf';
const critic = 'https://github.com/CriticMarkup/CriticMarkup-toolkit#the-markup';
const quarto = 'https://quarto.org/docs';

const cases: Rule[] = [
  {
    spec: 'https://help.obsidian.md/advanced-syntax#tables',
    name: 'table cells can calculate, and have a color and a width',
    source:
      '| A {width=30%} | =sum | C |\n|---|---|---|\n| $1,200.50 {.red} | 2 kg | =sum(left) |\n| -$200 | n/a | =sum(left) |\n| **=sum** | =count | =sum |\n| $0.50 | 3 kg | |\n| =sum {.blue .big} | =SUM(above) | =sum(up) |\n| x{y} {title=t} | =average | =max(left) |\n| 1. **=sum** | <br> | |\n\n| |\n|-|\n| 1.234,50 € |\n| 0,1 € |\n| 0,2 € |\n| =sum |\n\n| |\n|-|\n| Item 2 |\n| 2024-01-05 |\n| =min |\n| =sum |',
    text: {
      'table:nth-of-type(1) th': ['A', '=sum', 'C'],
      'tr:nth-child(1) > td.red': ['$1,200.50'],
      'table:nth-of-type(1) td:nth-child(1)': [
        '$1,200.50',
        '-$200',
        '$1,000.50',
        '$0.50',
        '$1,001.00',
        'x{y} {title=t}',
        '1. =sum',
      ],
      'table:nth-of-type(1) td:nth-child(2)': ['2 kg', 'n/a', '2', '3 kg', '5 kg', '2.50 kg', ''],
      'table:nth-of-type(1) td:nth-child(3)': [
        '1,202.50',
        '-$200',
        '1,002.50',
        '',
        '=sum(up)',
        '2.50 kg',
        '',
      ],
      'td.blue.big': ['$1,001.00'],
      'table:nth-of-type(2) td': ['1.234,50 €', '0,1 €', '0,2 €', '1.234,80 €'],
      'table:nth-of-type(3) td': ['Item 2', '2024-01-05', '–', '0'],
    },
    attributes: { th: { width: '30%' } },
  },
  {
    spec: 'https://help.obsidian.md/syntax#Inline+code',
    name: 'inline code can name its language',
    source: 'Run `a = 1`{.js} and `b`.',
    text: { 'code.language-js': ['a = 1'], 'code:not([class])': ['b'] },
  },
  {
    spec: 'https://github.com/github/gemoji',
    name: 'emoji names show emoji, except in code, after a letter or digit, or when unknown',
    source: '*:smile:*:+1: at 1:100:2, a:smile:, :nope:, `:smile:`, \\:smile:.\n\n| :tada: |\n|-|',
    text: {
      p: ['😄👍 at 1:100:2, a:smile:, :nope:, :smile:, :smile:.'],
      th: ['🎉'],
    },
  },
  {
    spec: 'https://www.w3.org/TR/ruby/',
    name: 'a word or each of its characters can have a reading',
    source: '{漢字|かんじ} {食べる|た||} {漢字|a|b|c} {word|x} {漢字}\n\n| {漢\\|かん} |\n|-|',
    text: {
      'p > ruby > rt': ['かんじ', 'た', '', ''],
      'p > ruby': ['漢字かんじ', '食たべる'],
      p: ['漢字かんじ 食たべる {漢字|a|b|c} {word|x} {漢字}'],
      'th > ruby > rt': ['かん'],
    },
  },
  {
    spec: 'https://help.obsidian.md/callouts',
    name: 'one list item can be a callout',
    source: '- [!TIP] Use **this**\n  - Nested\n- [!tip]\n- [x] [!bug] Done\n- Plain [!tip] text',
    text: {
      'li[data-callout="tip"] > .callout-icon + strong': ['this'],
      'li.is-checked[data-callout="bug"]': [' Done'],
      'li:not([data-callout])': ['Nested', '[!tip]', 'Plain [!tip] text'],
    },
  },
  {
    spec: pandoc + '#extension-fenced_divs',
    name: 'nested Divs preserve block and inline structure',
    source: ':::: {.outer}\n\n::: {.inner}\n\n**Nested**\n\n:::\n\n::::',
    text: { '.outer > .inner > p > strong': ['Nested'] },
  },
  {
    spec: pandoc + '#extension-bracketed_spans',
    name: 'bracketed spans retain native emphasis',
    source: '[Read **this**]{.important}',
    text: { 'span.important > strong': ['this'] },
  },
  {
    spec: pandoc + '#extension-attributes',
    name: 'attributes go above a block, after inline text and first in a list item',
    source:
      '{.a title="T"}\nText *b*{.b}{.c}.\n\n- {.item} One\n- Two\n\n{.quote}\n> Q\n\n{.items}\n- Three',
    text: {
      'p.a': ['Text b.'],
      'em.b.c': ['b'],
      'li.item': [' One'],
      'blockquote.quote': ['Q'],
      'ul.items': ['Three'],
    },
    attributes: { 'p.a': { title: 'T' } },
    presentation: true,
  },
  {
    spec: pandoc + '#extension-definition_lists',
    name: 'a term can have multiple definitions',
    source: 'Before.\n\nTerm\n\n: First.\n\n: Second.\n\nAfter.',
    text: {
      'body > p': ['Before.', 'After.'],
      'dl > dt': ['Term'],
      'dl > dd': ['First.', 'Second.'],
    },
  },
  {
    spec: pandoc + '#extension-line_blocks',
    name: 'line blocks preserve indentation and do not consume native tables or code',
    source:
      '| One **line**\n|   Two\n  continues.\n\n| Key | Value |\n| --- | --- |\n| X | Y |\n\n```md\n| literal\n```',
    text: {
      '.line-block > .line': ['One line', '  Two continues.'],
      '.line-block strong': ['line'],
      'table td': ['X', 'Y'],
      'pre code': ['| literal'],
    },
  },
  {
    spec: pandoc + '#extension-example_lists',
    name: 'example references resolve forward across lists',
    source: 'See (@second).\n\n(@first) First.\n\nBreak.\n\n(@second) Second.',
    text: { 'ol > li': ['First.', 'Second.'], 'p > a': ['(2)'] },
    attributes: { 'ol:nth-of-type(2)': { start: '2' } },
  },
  {
    spec: pandoc + '#extension-fancy_lists',
    name: 'alphabetic lists start at the first marker ordinal',
    source: 'c. Third\nd. Fourth',
    text: { 'ol > li': ['Third', 'Fourth'] },
    attributes: { ol: { start: '3' } },
  },
  {
    spec: pandoc + '#superscripts-and-subscripts',
    name: 'paired scripts preserve escaped spaces and bare tildes stay literal',
    source: String.raw`H~2~O and x^two\ words^. ~100, ~word, and H~2.`,
    text: {
      sub: ['2'],
      sup: ['two\u00a0words'],
      p: ['H2O and xtwo\u00a0words. ~100, ~word, and H~2.'],
    },
  },
  {
    spec: pandoc + '#extension-table_captions',
    name: 'a table caption preserves inline Markdown',
    source: '| Site | Count |\n| ---- | ----: |\n| Hill | 3 |\n\nTable: **Survey**',
    text: { 'table caption strong': ['Survey'], 'table tbody td': ['Hill', '3'] },
  },
  {
    spec: pandoc + '#extension-grid_tables',
    name: 'the last pair of double lines marks a grid table footer',
    source:
      '+-------+---+\n| Key   | N |\n+=======+===+\n| A     | 1 |\n+-------+---+\n| B     | 2 |\n+=======+===+\n| Total | 3 |\n+=======+===+',
    text: {
      'table > thead > tr > th': ['Key', 'N'],
      'table > tbody > tr > td': ['A', '1', 'B', '2'],
      'table > tfoot > tr > td': ['Total', '3'],
    },
  },
  {
    spec: mmd,
    name: 'a contents list links to the headings',
    source: '{{TOC}}\n\n# First\n\n# Second',
    text: { 'nav a': ['First', 'Second'] },
    presentation: true,
  },
  {
    spec: mmd,
    name: 'a contents list can have a title and numbers',
    source: '{.numbered title="On this page"}\n{{TOC}}\n\n# First\n\n## Inner',
    text: { 'nav > h2': ['On this page'], 'nav > ol > li > ol > li > a': ['Inner'] },
    presentation: true,
  },
  {
    spec: mmd,
    name: 'an empty footnotes block holds the footnotes',
    source: 'One[^a].\n\n::: {#footnotes}\n:::\n\nAfter^[Inline.].\n\n[^a]: Note.',
    text: { '#footnotes > section > ol > li > p': ['Note.↩︎'] },
    attributes: { '#footnotes + p a': { href: '#fn-2' } },
    presentation: true,
  },
  {
    spec: pandoc + '#heading-identifiers',
    name: 'attributes at the end of a heading are not part of its text',
    source:
      '## Methods *now* {#sec:methods .wide}\n\n## Preface {-}\n\n[@sec:methods; @sec:preface]',
    text: {
      'h2.wide:not(:has(> .none))': ['Methods now '],
      'h2.unnumbered': ['Preface '],
    },
    presentation: true,
  },
  {
    spec: 'https://michelf.ca/projects/php-markdown/extra/#spe-attr',
    name: 'closing hashes before heading attributes are not part of the heading',
    source: '# One # {#sec:one}\n\n# Two \\# {.two}\n\nC# # {.c}\n---',
    text: { 'h1:not(.two)': ['One'], 'h1.two': ['Two # '], 'h2.c': ['C# # '] },
    presentation: true,
  },
  {
    spec: 'https://lierdakil.github.io/pandoc-crossref/#references',
    name: 'a written prefix replaces the default and a capital letter capitalizes it',
    source:
      '---\nfigPrefix: [fig., figs.]\n---\n\n[Plate @fig:a], @fig:a, @Fig:a, [-@fig:a], [@Fig:a; @fig:b]\n\n![A](a.png){#fig:a}\n\n![B](b.png){#fig:b}',
    text: { p: ['Plate 1, fig. 1, Fig. 1, 1, Figs. 1, 2'] },
    presentation: true,
  },
  {
    spec: 'https://lierdakil.github.io/pandoc-crossref/#equation-labels',
    name: 'a label after a display equation numbers it',
    source: '$$x$$ {#eq:energy}\n\nSee [@eq:energy].',
    text: { '.math-block > .markdown-plus-equation-number': ['(1)'], p: ['See Equation 1.'] },
    presentation: true,
  },
  {
    spec: 'https://mystmd.org/guide/code',
    name: 'a code block can show a file name and emphasize lines',
    source:
      '```js {filename="a.js" emphasize-lines="3, 1"}\na\nb\nc\n```\n\n```js {emphasize-lines="0,3-2"}\nx\n```',
    text: {
      '.markdown-plus-code-filename + pre > code:first-child': ['a\nb\nc'],
      'pre:not(.markdown-plus-code-lines) > code': ['x'],
      '.markdown-plus-code-rows > :not(.markdown-plus-emphasized-line)': [''],
    },
    presentation: true,
  },
  {
    spec: critic,
    name: 'revision delimiters produce the five documented mark types',
    source: '{++add++} {--drop--} {~~before~>after~~} {==marked==}{>>review<<}',
    text: {
      ins: ['add', 'after'],
      del: ['drop', 'before'],
      mark: ['marked'],
      '[role=note]': ['review'],
    },
  },
  {
    spec: quarto + '/output-formats/html-basics.html#tabsets',
    name: 'tabset headings delimit panels',
    source: '::: {.panel-tabset}\n\n## North\n\nOne.\n\n## South\n\nTwo.\n\n:::',
    text: {
      '.panel-tabset > section > h2': ['North', 'South'],
      '.panel-tabset > section > p': ['One.', 'Two.'],
    },
  },
  {
    spec: quarto + '/authoring/cross-references.html#theorems-and-proofs',
    name: 'theorems are numbered by kind, and their names are not sections',
    source:
      '---\nnumberSections: true\nsectionsDepth: -1\n---\n\n{{TOC}}\n\n# One\n\n::: {#thm:line}\n\n## Line *L* {.wide}\n\nText.\n\n:::\n\n::: {#cor:a}\n\nFirst.\n\n:::\n\n::: {#cor:b}\n:::\n\n::: {.proof}\n\nClear.\n\n:::\n\n## Two\n\nSee @thm:line, [@cor:a; @cor:b] and @sec:two.\n\n{#sec:two}\n### Three',
    text: {
      '[data-markdown-plus-theorem-title]': [
        'Theorem 1 (Line L)',
        'Corollary 1',
        'Corollary 2',
        'Proof',
      ],
      'nav a': ['1 One', '1.1 Two', '1.1.1 Three'],
      'h2:not(:has([data-markdown-plus-theorem-title]))': ['1.1 Two'],
      'body > p': ['See Theorem 1, Corollaries 1, 2 and Section 1.1.1.'],
    },
    presentation: true,
  },
  {
    spec: quarto + '/authoring/figures.html#figure-panels',
    name: 'a Div can lay out its blocks in columns, with or without a figure number',
    source:
      '::: {layout-ncol=2}\n\n![A](a.png)\n\n![B](b.png)\n\n:::\n\n::: {#fig:x layout-ncol=3}\n\n![C](c.png)\n\n![D](d.png)\n\nBoth.\n\n:::',
    text: {
      'div[layout-ncol="2"] > figure > figcaption': ['A', 'B'],
      'figure[layout-ncol="3"] > figcaption': ['Both.'],
    },
    attributes: {
      'div[layout-ncol]': { style: 'grid-template-columns: repeat(2, minmax(0, 1fr));' },
    },
    presentation: true,
  },
  {
    spec: quarto + '/authoring/cross-references.html',
    name: 'a figure label resolves in a forward reference',
    source: 'See @fig:survey.\n\n![Survey](sample.svg){#fig:survey}',
    text: {
      'figure figcaption': ['Survey'],
      '[data-markdown-plus-reference][href]': ['Figure 1'],
    },
    presentation: true,
  },
];

for (const rule of cases) {
  test(rule.name, () => {
    const root = renderSpec(rule.source, rule.presentation);
    try {
      for (const [selector, expected] of Object.entries(rule.text))
        assert.deepEqual(
          [...root.querySelectorAll(selector)].map((node) =>
            node.textContent?.replace(/^\n|\n$/g, ''),
          ),
          expected,
          rule.spec + ' ' + selector,
        );
      for (const [selector, attributes] of Object.entries(rule.attributes ?? {}))
        for (const [name, expected] of Object.entries(attributes))
          assert.equal(root.querySelector(selector)?.getAttribute(name), expected, rule.spec);
    } finally {
      root.ownerDocument.defaultView?.close();
    }
  });
}
test('a second view of a note keeps its custom IDs, and one view never repeats an ID', () => {
  for (const source of ['::: {#x}\n\nText\n\n:::', 'a ![A](a.png){#x}', '[l](https://e.com){#x}']) {
    const { document } = new JSDOM(
      '<div class="markdown-preview-view"></div><div class="markdown-preview-view"></div>',
    ).window;
    const registry = new NumberingRegistry();
    for (const view of document.querySelectorAll('div'))
      for (let copy = 0; copy < 2; copy++) {
        const root = document.createElement('div');
        root.innerHTML = nativeHtml(source);
        view.append(root);
        presentReading(root, new RenderBinding(analyze(source, registry)), registry);
      }
    const views = [...document.querySelectorAll('.markdown-preview-view')];
    assert.deepEqual(
      views.map((view) => view.querySelectorAll('[id="x"]').length),
      [1, 1],
      source,
    );
    document.defaultView?.close();
  }
});

test('removed syntax stays visible as it was written', () => {
  for (const line of [
    'A [?term] here.',
    '[?term]: A definition.',
    'The title is [%title].',
    '*[HTML]: Hypertext Markup Language',
    '{:important: .highlight}',
    '{:toc}',
    '{:footnotes .notes}',
    '{:.note}',
    'Some **text**{:.note}.',
    '% A title',
    'See [Methods].',
    'Some **text**{:important}.',
  ]) {
    const root = renderSpec('---\ntitle: Note\n---\n\n' + line, true);
    root.querySelector('.frontmatter')?.remove();
    assert.equal(root.textContent?.trim(), line.replaceAll('**', ''), line);
    root.ownerDocument.defaultView?.close();
  }
});

test('an embedded block inside a sentence is marked, and an embed on its own line is not', () => {
  for (const [source, expected] of [
    ['The limit is ![[R#^max]] per day.', 1],
    ['x **![[R#^max]]** y', 1],
    ['- Rule: ![[R#^max]]', 1],
    ['a ![[R#^max]]{.big} b', 1],
    ['![[R#^max]]', 0],
    ['text\n![[R#^max]]\nmore', 0],
    ['![[R#^a]] ![[R#^b]] ^id', 0],
    ['The section ![[R#Heading]] here', 0],
  ] as const) {
    const root = renderSpec(source, true);
    assert.equal(root.querySelectorAll('.markdown-plus-inline-embed').length, expected, source);
    root.ownerDocument.defaultView?.close();
  }
  assert.equal(renderSpec('Forty ^max', true).querySelector('p')!.textContent, 'Forty');
});

test('a property embed leaves a place for the value and reads nested names', () => {
  const root = renderSpec(
    'Costs ![[P#:price]], ![[#:a.b|x]], ![[P#^t:A.B c]] and `![[#:no]]` ![[P#Heading]].',
    true,
  );
  assert.deepEqual(
    [...root.querySelectorAll('[data-markdown-plus-value]')].map((place) =>
      place.getAttribute('data-markdown-plus-value'),
    ),
    ['P#:price', '#:a.b', 'P#^t:A.B c'],
  );
  assert.equal(root.querySelectorAll('.internal-embed').length, 1);
  root.ownerDocument.defaultView?.close();

  const properties = {
    Price: 0,
    'a.b': 'dotted',
    a: { b: 'nested', c: [1, null, 'x'] },
    empty: null,
    done: false,
    rows: [{ id: 7 }],
  };
  for (const [name, expected] of [
    ['price', ['0']],
    ['a.b', ['dotted']],
    ['a.c', ['1', 'x']],
    ['done', ['false']],
    ['rows.0.id', ['7']],
    ['a', undefined],
    ['empty', undefined],
    ['constructor', undefined],
    ['price.x', undefined],
  ] as const)
    assert.deepEqual(propertyText(propertyValue(properties, name)), expected, name);
  assert.deepEqual(
    propertyNames(properties).map(({ name }) => name),
    ['Price', 'a.b', 'a.b', 'a.c', 'empty', 'done', 'rows.0.id'],
  );
});

test('a note goes on from the numbers of the note before it, as one long document', () => {
  const notes = [
    '# One\n\n## Part\n\n![A](a.png){#fig:a}\n\n$$x$$ {#eq:a}',
    '## Next\n\n![B](b.png){#fig:b}\n\n# Two {#sec:two}\n\n![C](c.png){#fig:c}\n\nText.[^1]\n\n[^1]: Note.',
  ];
  for (const properties of ['numberSections: true\nsectionsDepth: -1', 'chapters: true']) {
    const yaml = `---\n${properties}\n---\n`;
    const whole = analyzeAfter(undefined, yaml + notes.join('\n\n'));
    const first = analyzeAfter(undefined, yaml + notes[0]);
    const second = analyzeAfter(first.end, yaml + notes[1]);
    assert.deepEqual(second.end, whole.end);
    for (const id of ['fig:b', 'fig:c', 'sec:two']) {
      const { ordinal, chapter } = second.model.targets!.get(id)!;
      const expected = whole.model.targets!.get(id)!;
      assert.deepEqual([ordinal, chapter], [expected.ordinal, expected.chapter], id);
    }
    assert.deepEqual(
      second.model.outline!.map(({ numbers }) => numbers),
      whole.model.outline!.slice(2).map(({ numbers }) => numbers),
    );
    assert.equal(second.model.footnotes[0].ordinal, 1);
  }
});

test('a code line takes its note from the numbered list right below the code', () => {
  const list = '\n\n1. One\n2. *Two*';
  const block = (code: string, after = list) =>
    analyze(`Start\n\n\`\`\`js\n${code}\n\`\`\`${after}`, new NumberingRegistry());
  for (const [line, clean, numbers] of [
    ['a() // <1>', 'a()', [1]],
    ['a()  # <1> <2>', 'a()', [1, 2]],
    ['a /* <2> */  ', 'a', [2]],
    ['<b></b> <!-- <1> -->', '<b></b>', [1]],
    ['{"a": 1} <1>', '{"a": 1}', [1]],
    ['a() // why <1>', 'a() // why', [1]],
  ] as const) {
    const { codeNotes, source } = block(`x\n${line}\ny`);
    assert.equal(codeNotes?.[0].text, `x\n${clean}\ny`, line);
    const [marker] = codeNotes![0].markers;
    assert.deepEqual([...marker.numbers], numbers);
    assert.match(source.slice(marker.from, marker.to), /^\S*.*<\d>( -->| \*\/)?$/);
    assert.equal(source.slice(0, marker.from).split('\n').at(-1)!.trimEnd(), clean);
    assert.deepEqual({ ...codeNotes![0].labels }, { 1: 'One', 2: 'Two' });
  }
  // Not at the end, part of the code, or without an item in a list right below.
  for (const line of ['a = "# <1>"', 'let a: List<1>', 'a <3>', 'a <1> <3>', '<1> a'])
    assert.equal(block(line).codeNotes, undefined, line);
  for (const after of ['', '\n\n- One', '\n\nText\n\n1. One', '\n\na. One'])
    assert.equal(block('a // <1>', after).codeNotes, undefined, after);
  const quoted = '> [!note] T\n> ```js\n> a // <1>\n> ```\n>\n> 1. One';
  const [marker] = analyze(quoted, new NumberingRegistry()).codeNotes![0].markers;
  assert.equal(quoted.slice(marker.from, marker.to), '// <1>');
  assert.match(
    nativeHtml(quoted),
    /<code[^>]*data-markdown-plus-code-notes="[^"]+"[^>]*>a\n<\/code>/,
  );
});

test('a renamed property is the one new key with the same value', () => {
  const before = { price: 40, limits: { daily: 7, weekly: 9 }, note: 'x' };
  for (const [after, name, expected] of [
    [{ cost: 40, limits: before.limits, note: 'x' }, 'price', 'cost'],
    [{ ...before, limits: { day: 7, weekly: 9 } }, 'limits.daily', 'limits.day'],
    [{ price: 40, caps: before.limits, note: 'x' }, 'limits.daily', 'caps.daily'],
    [{ ...before, price: 41 }, 'price', 'price'],
    // Deleted, or replaced by something else.
    [{ limits: before.limits, note: 'x' }, 'price', undefined],
    [{ size: 5, limits: before.limits, note: 'x' }, 'price', undefined],
    [{ a: 40, b: 40, limits: before.limits, note: 'x' }, 'price', undefined],
    // Still being typed.
    [{ '': 40, limits: before.limits, note: 'x' }, 'price', null],
    [{ ...before, limits: { '': 7, weekly: 9 } }, 'limits.daily', null],
    [undefined, 'price', null],
    [{ ...before, extra: 1 }, 'missing', 'missing'],
  ] as const)
    assert.equal(renamedProperty(before, after, name), expected, JSON.stringify(after));
});

test('a table value is found by the names of its row and column, and keeps its place', () => {
  const read = (...rows: string[]) => {
    const root = renderSpec(
      ['| Region | Year | Count v1.2 |', '|---|---|---|', ...rows].join('\n'),
      true,
    );
    return tableGrid(root.querySelector('table')!)!;
  };
  const rows = ['| North | 2024 | 11 |', '| ^ | 2025 | **12** |', '| To [x] | < | 23 |'];
  const grid = read(...rows);
  const text = (name: string) => findCells(grid, name).map((cell) => cell.textContent);
  assert.deepEqual(text('to x.count V1.2'), ['23']);
  assert.deepEqual(text('To x.Year'), ['To [x]']);
  assert.deepEqual(text('North.Count v1.2'), ['11', '12']);
  assert.deepEqual(text('North.2025.Count v1.2'), ['12']);
  for (const missing of ['2025.Count v1.2', 'South.Year', 'Count v1.2', '.Year', 'North'])
    assert.deepEqual(text(missing), [], missing);
  assert.deepEqual(
    cellNames(grid).map(({ name }) => name),
    [
      'North.11.Year',
      'North.2024.Count v1.2',
      'North.12.Year',
      'North.2025.Count v1.2',
      'To x.Count v1.2',
    ],
  );

  const name = 'To x.Count v1.2';
  const after = (last: string, ...more: string[]) =>
    renamedCell(grid, read(...rows.slice(0, 2), last, ...more), name);
  assert.equal(after('| Sum | < | 24 |'), 'Sum.Count v1.2');
  assert.equal(after('| North | 2026 | 23 |'), 'North.2026.Count v1.2');
  assert.equal(after('| To [x] | < | 99 |'), name);
  assert.equal(after('| | < | 23 |'), undefined);
  assert.equal(after('| Sum | < | 23 |', '| More | 1 | 2 |'), undefined);

  const change = (from: string, to: string) => {
    const state = EditorState.create({ doc: from });
    const { changes, newDoc } = state.update({ changes: { from: 0, to: from.length, insert: to } });
    return isRearranged(state.doc, newDoc, changes);
  };
  assert.equal(
    change('| a | b |\n|---|---|\n| c | d |', '| a   | b |\n|-----|---|\n| cxx | d |'),
    false,
  );
  assert.equal(change('| a |\n|---|\n| c |\n| d |', '| a |\n|---|\n| d |\n| c |'), true);
  assert.equal(change('| a |\n|---|', '| a |\n|---|\n| b |'), true);
});

test('cells with only < or ^ join a neighbor in a pipe table', () => {
  const table = (...rows: string[]) => `| a | b | c |\n|---|---|---|\n${rows.join('\n')}`;
  for (const [source, ...expected] of [
    [table('| x | < | 1 |', '| ^ | < | 2 |'), 'a b c', 'x:2x2 1', '2'],
    [
      table('| x | < | < |', '| y | 1 | 2 |', '| ^ | 3 | 4 |'),
      'a b c',
      'x:1x3',
      'y:2x1 1 2',
      '3 4',
    ],
    ['| a | < |\n|---|---|\n| ^ | y |', 'a:1x2', '^ y'],
    // These would not make a rectangle, or are escaped.
    [table('| x | < | 1 |', '| ^ | y | 2 |'), 'a b c', 'x:1x2 1', '^ y 2'],
    [table('| < | \\< | `^` |', '| 1 | \\^ | ^ 2 |'), 'a b c', '< < ^', '1 ^ ^ 2'],
    [table('| x | < | 1 |') + '\n\nTable: Cap ^tbl-x', 'a b c', 'x:1x2 1'],
  ]) {
    const root = renderSpec(source, true);
    assert.deepEqual(
      [...root.querySelectorAll('tr')].map((row) =>
        [...row.cells]
          .filter((cell) => !cell.matches('.markdown-plus-merged-cell'))
          .map(
            (cell) =>
              cell.textContent +
              (cell.rowSpan * cell.colSpan > 1 ? `:${cell.rowSpan}x${cell.colSpan}` : ''),
          )
          .join(' '),
      ),
      expected,
      source,
    );
    root.ownerDocument.defaultView?.close();
  }
});

test('margin notes repeat a footnote beside its first reference', () => {
  const all = '---\nfootnotes: margin\n---\n';
  for (const [source, notes, hidden, onlyMargin] of [
    ['a^[One *x*]{.margin} b^[Two]', ['1One x'], 1, false],
    ['a[^n]{.margin}\n\n[^n]: One', ['1One'], 1, true],
    ['a^[One] b^[Two]', [], 0, false],
    [all + 'a[^n] b[^n] c^[Two]\n\n[^n]: One\n\n    More', ['1OneMore', '2Two'], 2, true],
    [all + '- a^[One]', ['1One'], 1, true],
    // A paragraph cannot hold these, or there is no margin beside them.
    [all + 'a[^n]\n\n[^n]:\n    - list', [], 0, false],
    [all + 'a[^n]\n\n[^n]: See^[two]', [], 0, false],
    [all + '| a |\n|---|\n| b^[One] |', [], 0, false],
    [all + '> [!note]\n> b^[One]', [], 0, false],
  ] as const) {
    const root = renderSpec(source, true),
      count = (selector: string) => root.querySelectorAll(selector).length;
    assert.deepEqual(
      [
        ...root.querySelectorAll('p .markdown-plus-margin-note, li > .markdown-plus-margin-note'),
      ].map((node) => node.textContent),
      notes,
      source,
    );
    assert.equal(count('.footnotes li .markdown-plus-margin-source'), hidden, source);
    assert.equal(count('.markdown-plus-margin-only') > 0, onlyMargin, source);
    assert.ok(!root.textContent!.includes('{.margin}'), source);
    root.ownerDocument.defaultView?.close();
  }
});

test('Obsidian block IDs number figures, tables, code, equations and callouts', () => {
  const diagram = '```mermaid\ngraph TD\n```',
    table = '| a |\n|---|\n| 1 |',
    code = '```js\nx\n```';
  const captions = 'figcaption, caption, .markdown-plus-equation-number, .callout-title-inner';
  for (const [source, ...expected] of [
    ['![[a.png|How *it* works]] ^fig-x', 'Figure 1: How it works'],
    ['![[a.png|Cap|50%]]\n^fig-x', 'Figure 1: Cap'],
    ['![[a.png|100]] ^fig-x', 'Figure 1'],
    ['![Cap|100](a.png) ^fig-x', 'Figure 1: Cap'],
    [`${diagram}\n^fig-x`, 'Figure 1'],
    [
      `Figure: A\n\n${diagram}\n\n^fig-a\n\nFigure: B\n\n${diagram}\n\n^fig-b`,
      'Figure 1: A',
      'Figure 2: B',
    ],
    [`${table}\n\nFigure: Cap ^fig-x`, 'Figure 1: Cap'],
    [`${table}\n\nTable: Cap\n\n^tbl-x`, 'Table 1: Cap'],
    [`${table}\n\n^tbl-x`, 'Table 1'],
    [`${code}\n\nListing: Cap ^lst-x`, 'Listing 1: Cap'],
    ['$$\nx\n$$\n^eq-x', '(1)'],
    ['$$x$$\n^eq-x\n\n$$y$$ ^eq-y\n\n$$z$$\n\n^eq-z', '(1)', '(2)', '(3)'],
    ['---\nautoEqnLabels: true\n---\n\n$$x$$\n\nText $$y$$ goes on.\n\n$$z$$', '(1)', '(2)'],
    ['> [!theorem] Pythagoras\n> x\n\n^thm-x', 'Theorem 1: Pythagoras'],
    ['> [!lemma]\n> x\n\n^lem-x', 'Lemma 1'],
    [
      '::: {layout-ncol=2}\n\n![[a.png|A]] ^fig-a\n\n![[b.png|B]] ^fig-b\n\nBoth.\n\n:::\n\n^fig-x',
      '(a) A',
      '(b) B',
      'Figure 1: Both.',
    ],
    ['![[a.png|Old form]]{#fig:x}', 'Old form'],
    // None of these is a figure.
    ['Text ^fig-x'],
    [`Figure: hello\n\n${diagram}`],
    [`${diagram}\n^abc`],
    ['$$x$$\n^abc'],
    ['![[a.png|Cap]] ^abc'],
  ]) {
    const root = renderSpec(source, true);
    assert.deepEqual(
      [...root.querySelectorAll(captions)].map((node) => node.textContent!.trim()),
      expected,
      source,
    );
    root.ownerDocument.defaultView?.close();
  }
});

test('an unknown attribute is left out and does not break the rest of its list', () => {
  const figure = renderSpec(
    '![Cap](a.png){#fig:x fig-alt="Alt"}\n\nSee [@fig:x].\n\n[a]{.b foo=1} [c]{foo=1} [d]{.b onclick=1}',
    true,
  );
  assert.equal(figure.textContent!.includes('fig-alt'), false);
  assert.match(figure.textContent!, /See Figure 1\.\s*a \[c\]\{foo=1\} \[d\]\{\.b onclick=1\}/);
  figure.ownerDocument.defaultView?.close();
});

test('attribute policy rejects unsafe fragments and preserves literal regions and native links', () => {
  const source =
    '[Native][link]{.valid}\n\n[ignored]{onclick="example()"}\n\n`{:style: .literal}`\n\n[link]: https://example.com';
  const root = renderSpec(source, true);
  try {
    assert.equal(root.querySelector('a')?.getAttribute('href'), 'https://example.com');
    assert.equal(root.querySelector('[onclick]'), null);
    assert.equal(root.querySelector('.literal'), null);
    assert.equal(root.querySelector('code')?.textContent, '{:style: .literal}');
  } finally {
    root.ownerDocument.defaultView?.close();
  }
});
