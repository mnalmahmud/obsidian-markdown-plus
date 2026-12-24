import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { nativeHtml, analyze } from './native-source';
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
    text: { '.math-block > .extended-markdown-equation-number': ['(1)'], p: ['See Equation 1.'] },
    presentation: true,
  },
  {
    spec: pandoc + '#extension-implicit_header_references',
    name: 'a heading name in brackets links to it unless a link definition has that name',
    source:
      '[My Heading], [text][my heading], [Ref][] and [none]\n\n# My Heading\n\n# Ref\n\n[ref]: https://example.com',
    text: {
      'a[data-extended-markdown-heading-reference="0"]': ['My Heading', 'text'],
      'a[href="https://example.com"]': ['Ref'],
      p: ['My Heading, text, Ref and [none]'],
    },
  },
  {
    spec: pandoc + '#extension-raw_attribute',
    name: 'raw HTML is shown and raw text for other formats is left out',
    source:
      'A `<b>x</b>`{=html}`\\y`{=latex} b\n\n```{=html}\n<i>z</i>\n```\n\n```{=latex}\n\\w\n```',
    text: { 'p > b': ['x'], p: ['A x b'], i: ['z'], 'code, pre': [] },
  },
  {
    spec: pandoc + '#extension-pandoc_title_block',
    name: 'percent lines at the start of a note are its title block',
    source: '% My *title*\n  goes on\n% A; B\n% June\n\n% Not a title',
    text: {
      'header > h1.title': ['My title goes on'],
      'header > .author': ['A; B'],
      'header > .date': ['June'],
      'header + p': ['% Not a title'],
    },
  },
  {
    spec: 'https://mystmd.org/guide/code',
    name: 'a code block can show a file name and emphasize lines',
    source:
      '```js {filename="a.js" emphasize-lines="3, 1-2"}\na\nb\nc\n```\n\n```js {emphasize-lines="0,3-2"}\nx\n```',
    text: {
      '.extended-markdown-code-filename + pre.extended-markdown-emphasized-code > code': [
        'a\nb\nc',
      ],
      'pre:not(.extended-markdown-emphasized-code) > code': ['x'],
    },
    attributes: {
      code: {
        style:
          '--extended-markdown-emphasis: linear-gradient(to bottom, transparent 0lh, var(--highlight-background, var(--text-highlight-bg)) 0lh, var(--highlight-background, var(--text-highlight-bg)) 2lh, transparent 2lh, transparent 2lh, var(--highlight-background, var(--text-highlight-bg)) 2lh, var(--highlight-background, var(--text-highlight-bg)) 3lh, transparent 3lh);',
      },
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
      '[data-extended-markdown-theorem-title]': [
        'Theorem 1 (Line L)',
        'Corollary 1',
        'Corollary 2',
        'Proof',
      ],
      'nav a': ['1 One', '1.1 Two', '1.1.1 Three'],
      'h2:not(:has([data-extended-markdown-theorem-title]))': ['1.1 Two'],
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
      '[data-extended-markdown-reference][href]': ['Figure 1'],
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
test('attribute lists conform to recorded kramdown 2.5.2 results', async () => {
  const reference = JSON.parse(readFileSync('tests/kramdown.json', 'utf8')) as {
    cases: {
      name: string;
      source: string;
      difference?: string;
      targets: { selector: string; attributes: Record<string, string> }[];
    }[];
  };
  for (const example of reference.cases) {
    const root = renderSpec(example.source, true);
    if (example.difference === 'documented-adjacency') {
      assert.equal(root.querySelector('.orphan'), null);
      continue;
    }
    for (const target of example.targets) {
      const element =
        target.selector === 'img'
          ? (root.querySelector('.internal-embed') ?? root.querySelector('img'))
          : root.querySelector(target.selector);
      assert.ok(element, example.name + ': ' + target.selector);
      for (const [name, value] of Object.entries(target.attributes)) {
        if (
          name === 'class' &&
          (['A', 'IMG'].includes(element.tagName) || target.selector === 'img')
        ) {
          for (const token of value.split(/\s+/))
            assert.ok(
              element.classList.contains(token),
              example.name + ': ' + target.selector + ' .' + token,
            );
          continue;
        }
        if (name === 'id' && /^H[1-6]$/.test(element.tagName)) {
          assert.equal(element.id, '');
          assert.ok(element.getAttribute('data-heading'));
          continue;
        }
        assert.equal(element.getAttribute(name), value, example.name + ': ' + name);
      }
    }
  }
});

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
    'Some **text**{:important}.',
  ]) {
    const root = renderSpec('---\ntitle: Note\n---\n\n' + line, true);
    root.querySelector('.frontmatter')?.remove();
    assert.equal(root.textContent?.trim(), line.replaceAll('**', ''), line);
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
