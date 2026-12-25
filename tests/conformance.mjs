import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const reference = JSON.parse(readFileSync(new URL('./pandoc.json', import.meta.url), 'utf8'));
const pandoc = process.env.PANDOC ?? 'pandoc';
assert.equal(
  execFileSync(pandoc, ['--version'], { encoding: 'utf8' }).split('\n')[0],
  'pandoc ' + reference.version,
);
await build({
  entryPoints: ['tests/native-source.ts', 'src/features/citations/engine.ts'],
  outdir: 'build/tests/conformance',
  outbase: '.',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outExtension: { '.js': '.cjs' },
});
const require = createRequire(import.meta.url),
  { nativeHtml, analyzeCitations } = require('../build/tests/conformance/tests/native-source.cjs'),
  {
    formatCitations,
    readBibliography,
    citationStyle,
    documentCitations,
  } = require('../build/tests/conformance/src/features/citations/engine.cjs');
const terms = require('../src/generated/citation-terms.json')['en-US'];
const document = (html) => new JSDOM(html).window.document;
const text = (node) => {
  const copy = node.cloneNode(true);
  for (const block of copy.querySelectorAll('p,div,li,dt,dd')) block.append(' ');
  return copy.textContent.replace(/[\s\u00a0]+/g, ' ').trim();
};
const nodes = (root, selector) => [...root.querySelectorAll(selector)];
const cases = [
  [
    'nested spans',
    '[Important **text** [inner]{.underline}]{.important}',
    (root) =>
      nodes(root, 'span,u').map((node) => [
        node.tagName === 'U' ? 'underline' : node.className,
        text(node),
        !!node.querySelector('strong'),
      ]),
  ],
  [
    'nested Divs',
    '::: {.outer}\n\nBefore.\n\n::: {.inner}\n\nInside.\n\n:::\n\nAfter.\n\n:::',
    (root) =>
      nodes(root, 'div').map((node) => [node.className, text(node), node.parentElement.className]),
  ],
  [
    'paired scripts',
    'x^2^ and H~2~O.',
    (root) => nodes(root, 'sup,sub').map((node) => [node.tagName, text(node)]),
  ],
  [
    'fancy lists',
    'c. Third\nd. Fourth\n\ni. Roman\nii. Next',
    (root) =>
      nodes(root, 'ol').map((node) => [
        Number(node.getAttribute('start') ?? 1),
        node.getAttribute('type') ??
          { 'lower-alpha': 'a', 'lower-roman': 'i' }[node.style.listStyleType],
        nodes(node, 'li').map(text),
      ]),
  ],
  [
    'definition lists',
    'Term\n: First definition.\n\nOther\n: Second definition.',
    (root) => nodes(root, 'dt,dd').map((node) => [node.tagName, text(node)]),
  ],
  [
    'line blocks',
    '| First line\n|   Indented *line*\n| Third',
    (root) => {
      const lines = nodes(root, '.line');
      return (
        lines.length
          ? lines.map((line) => line.textContent)
          : root
              .querySelector('.line-block')
              .innerHTML.split(/<br\s*\/?>\n?/)
              .map((html) => document(html).body.textContent)
      ).map((line) => line.replaceAll('\u00a0', ' '));
    },
  ],
  [
    'example lists',
    'See (@later).\n\n(@first) First.\n\nInterlude.\n\n(@later) Later.\n\nSee (@first).',
    (root) =>
      nodes(root, 'ol').map((node) => [Number(node.getAttribute('start') ?? 1), text(node)]),
  ],
  [
    'grid table spans',
    '+----------+--------+\n| Group    | Value  |\n+=====+====+========+\n|     | a  | 10     |\n| Row +----+--------+\n|     | b  | 20     |\n+-----+----+--------+\n\nTable: Shared **measurements**',
    (root) =>
      nodes(root, 'tr').map((row) =>
        [...row.children].map((cell) => [cell.tagName, cell.rowSpan, cell.colSpan, text(cell)]),
      ),
  ],
];
for (const [name, source, select] of cases) {
  const expected = execFileSync(pandoc, ['--from=markdown', '--to=html5'], {
    input: source,
    encoding: 'utf8',
  });
  assert.deepEqual(select(document(nativeHtml(source))), select(document(expected)), name);
  console.log('✓ Pandoc:', name);
}
// The same CSL input and styles pass through two independently implemented engines.
const bibliography = readFileSync('tests/vault/references.bib', 'utf8'),
  items = readBibliography(bibliography);
writeFileSync('build/tests/conformance/references.json', JSON.stringify(items));
const citations = [
  ['parenthetical', '[@smith2024]'],
  ['cluster', '[@smith2024; @doe2025]'],
  ['locator and prefix', '[See @smith2024, pp. 12-15]'],
  ['author suppression', '[-@smith2024]'],
  ['repeated citation', '[@smith2024]\n\n[@smith2024]'],
  ['narrative', '@smith2024'],
];
for (const style of ['apa', 'ieee', 'chicago']) {
  const path = 'build/tests/conformance/style.csl';
  writeFileSync(path, citationStyle(style));
  for (const [name, source] of citations) {
    const reference = document(
        execFileSync(
          pandoc,
          [
            '--from=markdown',
            '--to=html5',
            '--citeproc',
            '--bibliography=build/tests/conformance/references.json',
            '--csl=' + path,
          ],
          { input: source, encoding: 'utf8' },
        ),
      ),
      requests = documentCitations(
        analyzeCitations(source, {
          noteStyle: style === 'chicago',
          identifiers: items.map((item) => String(item.id)),
          terms,
        }),
      ),
      narrative = requests[0]?.narrative,
      result = formatCitations(requests, items, { style }),
      rendered = nodes(
        reference,
        style === 'chicago' ? '.footnotes li p' : narrative ? 'body > p' : '.citation',
      );
    rendered.forEach((node) => node.querySelector('.footnote-back')?.remove());
    if (narrative && style === 'chicago') {
      const lead = reference.querySelector('body > p').cloneNode(true);
      lead.querySelector('.footnote-ref').remove();
      assert.equal(
        text(lead),
        text(document(result.authors[requests[0].id]).body),
        style + ' narrative author',
      );
    }

    assert.deepEqual(
      requests.map((request) => text(document(result.clusters[request.id]).body)),
      rendered.map(text),
      style + ' ' + name,
    );
    assert.deepEqual(
      nodes(document(result.bibliography), '.csl-entry').map(text),
      nodes(reference, '.csl-entry').map(text),
      style + ' ' + name + ' bibliography',
    );
    console.log('✓ Pandoc citeproc:', style, name);
  }
}
