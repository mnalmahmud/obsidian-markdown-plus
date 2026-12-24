import { createSession } from '../host/session.mjs';
import { exportPdf } from '../host/pdf.mjs';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

// Research stays outside release acceptance until its architectural questions are resolved.
const outputOption = process.argv.find((arg) => arg.startsWith('--output='));
const session = createSession(
  process.argv.slice(2),
  outputOption?.slice('--output='.length) ?? 'build/research/native',
);
const checks = [],
  outputs = [];
let observations, failure;
const paragraphs = 160;
const source =
  [
    '# Before',
    '::: {#research-outer .research-container lang=bn}',
    '## Inside',
    '::: {#research-inner .research-nested}',
    ...Array.from(
      { length: paragraphs },
      (_, i) =>
        `Research paragraph ${String(i).padStart(3, '0')}. বাংলা [[research-target|native link]].`,
    ),
    '> [!note] Native callout\n> বাংলা:\n>\n> 5. Callout first\n> 9. Callout second',
    '![[research-target#Target]]',
    '[Native footnote][^note].',
    ':::',
    '::: {#research-sibling}',
    'Sibling content.',
    ':::',
    ':::',
    '# After',
    'After container.',
    '[^note]: বাংলা footnote.',
  ].join('\n\n') + '\n';
try {
  await session.start();
  writeFileSync(join(session.output, 'containers.md'), source);
  observations = await session.client.evaluate(
    `(${probe.toString()})(${JSON.stringify(source)})`,
    60000,
  );
  assert.deepEqual(observations.headings.preceding, ['Introduction']);
  const c = observations.containers;
  assert.equal(c.outer, 1, 'One semantic outer container');
  assert.equal(c.inner, 1, 'One nested container');
  assert.equal(c.paragraphs, paragraphs, 'All paragraphs occur once inside their container');
  assert.ok(c.sibling && c.afterOutside && c.nativeLinks && c.embed && c.callout);
  assert.ok(observations.scroll.every((s) => s.outer === 1 && s.paragraphs === paragraphs));
  assert.ok(observations.edited && observations.cleanup && observations.sourceUnchanged);
  checks.push({
    name: 'Native grouped containers preserve structural ownership, edits, links and embeds',
    passed: true,
  });
  if (session.pdf) {
    outputs.push(await exportPdf(session, 'research-containers'));
    const text = execFileSync('pdftotext', ['-layout', outputs[0].path, '-'], { encoding: 'utf8' });
    for (let i = 0; i < paragraphs; i++)
      assert.equal(
        text.split(`Research paragraph ${String(i).padStart(3, '0')}.`).length - 1,
        1,
        'PDF paragraph ' + i,
      );
    assert.ok(
      !text.includes(':::') &&
        text.includes('Sibling content.') &&
        text.includes('After container.'),
    );
    checks.push({
      name: 'Native PDF retains every container paragraph once without fence syntax',
      passed: true,
    });
  }
} catch (error) {
  failure = error;
} finally {
  writeFileSync(
    join(session.output, 'report.json'),
    JSON.stringify(
      {
        passed: !failure,
        ...session.details,
        checks,
        outputs,
        observations,
        ...(failure ? { error: failure.stack } : {}),
      },
      null,
      2,
    ) + '\n',
  );
  await session.close();
}
if (failure) throw failure;
console.log(JSON.stringify({ passed: true, checks, observations }, null, 2));

async function probe(source) {
  const API = window.__EXTENDED_MARKDOWN_TEST_API__,
    pause = () => new Promise((resolve) => setTimeout(resolve, 80));
  const file = await app.vault.create('research-containers.md', source);
  await app.vault.create('research-target.md', '# Target\n\nEmbedded native content.\n');
  const leaf = app.workspace.activeLeaf;
  const parse = () => {
    let result;
    API.MarkdownPreviewRenderer.prototype.parseSync.call({
      text: source,
      parseFinish(_source, r) {
        result = r;
      },
    });
    const html = 'sections' in result ? result.sections.map((s) => s.html) : result.sectionHtml;
    return {
      sections: html.length,
      outerSections: html.filter((h) => h.includes('id="research-outer"')).length,
    };
  };
  let baseline;
  try {
    await app.plugins.disablePlugin('extended-markdown');
    baseline = parse();
  } finally {
    await app.plugins.enablePlugin('extended-markdown');
  }
  const grouped = parse();
  await leaf.setViewState({
    type: 'markdown',
    state: { file: file.path, mode: 'preview', source: false },
  });
  await app.workspace.revealLeaf(leaf);
  await new Promise((resolve) => leaf.view.previewMode.renderer.onRendered(resolve));
  const renderer = leaf.view.previewMode.renderer;
  const scopes = () => renderer.sections.map((s) => s.el);
  const all = (selector) => [
    ...new Set(
      scopes().flatMap((el) => [
        ...(el.matches(selector) ? [el] : []),
        ...el.querySelectorAll(selector),
      ]),
    ),
  ];
  const shape = () => {
    const outer = all('#research-outer')[0],
      inner = outer?.querySelector('#research-inner'),
      after = all('h1').find((el) => el.textContent === 'After');
    return {
      outer: all('#research-outer').length,
      inner: all('#research-inner').length,
      paragraphs: [...(outer?.querySelectorAll('p') ?? [])].filter((p) =>
        p.textContent.startsWith('Research paragraph '),
      ).length,
      sibling:
        !!outer?.querySelector(':scope > #research-sibling') &&
        !inner?.querySelector('#research-sibling'),
      afterOutside: !!after && !outer?.contains(after),
      nativeLinks: inner?.querySelectorAll('a.internal-link').length === 160,
      embed: !!inner?.querySelector('.internal-embed .markdown-embed-content'),
      callout: !!inner?.querySelector('.callout ol'),
    };
  };
  const scroll = [];
  for (const ratio of [0.5, 1, 0]) {
    const sections = renderer.sections,
      index = Math.min(sections.length - 1, Math.floor(sections.length * ratio));
    await renderer.showSection(sections[index]);
    sections[index].el.scrollIntoView({ block: 'center' });
    await pause();
    // Section grouping is measured separately from mounting every section for content inspection.
    scroll.push({ ratio, ...shape() });
  }
  for (const section of renderer.sections) await renderer.showSection(section);
  for (let i = 0; i < 60 && !shape().embed; i++) await pause();
  const containers = shape();
  const changed = source.replace('Research paragraph 080.', 'Research paragraph EDITED.');
  await app.vault.modify(file, changed);
  let edited = false;
  for (let i = 0; i < 60; i++) {
    for (const section of renderer.sections) await renderer.showSection(section);
    if (
      all('#research-inner p').some((p) => p.textContent.startsWith('Research paragraph EDITED.'))
    ) {
      edited = true;
      break;
    }
    await pause();
  }
  await app.vault.modify(file, source);
  await leaf.setViewState({
    type: 'markdown',
    state: { file: file.path, mode: 'source', source: false },
  });
  const editor = leaf.view.editor;
  editor.setCursor({ line: 0, ch: 0 });
  await pause();
  const livePreview = {
    fenceDecorations: editor.cm.dom.querySelectorAll('.extended-markdown-editor-fence').length,
    semanticContainer: !!editor.cm.dom.querySelector('#research-outer'),
  };
  const headings = {};
  for (const [name, text] of Object.entries({
    trailing: '## Introduction {.align-center}\n',
    preceding: '{.align-center}\n## Introduction\n',
  })) {
    const note = await app.vault.create('research-heading-' + name + '.md', text);
    for (let i = 0; i < 60 && !app.metadataCache.getFileCache(note)?.headings?.length; i++)
      await pause();
    headings[name] = (app.metadataCache.getFileCache(note)?.headings ?? []).map((h) => h.heading);
  }
  const sourceUnchanged = (await app.vault.read(file)) === source;
  await app.plugins.disablePlugin('extended-markdown');
  const cleanup = parse().outerSections === baseline.outerSections;
  await app.plugins.enablePlugin('extended-markdown');
  return {
    baseline,
    grouped,
    containers,
    scroll,
    edited,
    cleanup,
    sourceUnchanged,
    livePreview,
    headings,
  };
}
