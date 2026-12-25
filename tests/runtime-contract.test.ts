import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { nativeWorkerSession } from './native-source';
import { sourceOffset } from '../src/document/projection';
import { SourceUpdates } from '../src/app/sources';
import { replaceMethod } from '../src/core/hooks';
import { PresentationPatch } from '../src/view/patch';
import { EditorState } from '@codemirror/state';
import { keymap, type EditorView } from '@codemirror/view';
import { listEditing } from '../src/features/lists/editing';
import { NumberingRegistry } from '../src/core/registry';

test('Enter hands ordinary text and native lists back without starting document analysis', () => {
  const marker = new Error('Needs the semantic list model');
  const extension = listEditing({
    registry: new NumberingRegistry(),
    analyze() {
      throw marker;
    },
  });
  const invoke = (doc: string) => {
    const state = EditorState.create({
      doc,
      selection: { anchor: doc.length },
      extensions: extension,
    });
    const enter = state
      .facet(keymap)
      .flat()
      .find((binding) => binding.key === 'Enter')!;
    return enter.run!({ state, composing: false } as EditorView);
  };
  for (const line of ['Ordinary prose.', '> 12. Native list', 'word. More prose'])
    assert.equal(invoke(line), false);
  for (const line of ['> a. Alphabetic', '(4) Parenthesized', '(3@example) Named', '#. Auto'])
    assert.throws(
      () => invoke(line),
      (error) => error === marker,
    );
});

test('worker analysis reuses exact preview inputs and keeps changed parser options independent', () => {
  const worker = nativeWorkerSession();
  const source = 'Line one.\nLine two.\n\nText[^note].\n\n[^note]: Detail.';
  const preview = (breaks: boolean) =>
    worker
      .send({
        parseSections: source,
        options: { ...worker.options, breaks },
        parseOptions: { parseFrontmatter: true },
      })
      .sections.map((section: { html: string }) => section.html)
      .join('');
  assert.match(preview(true), /<br/);
  const count = worker.parses();
  assert.equal(worker.send({ analyzeSource: source }).syntax.document.source.text, source);
  assert.equal(worker.parses(), count);
  assert.doesNotMatch(preview(false), /<br/);
  assert.match(preview(true), /<br/);
  assert.equal(
    worker.send({ analyzeSource: source + '\n\nNew text.' }).syntax.document.source.text,
    source + '\n\nNew text.',
  );
});

test('a note that breaks the extended syntax is shown as Obsidian shows it', () => {
  const worker = nativeWorkerSession();
  const html = ({ sections }: { sections: { html: string }[] }) =>
    sections.map((section) => section.html).join('');
  const request = {
    parseSections: '# Title\n\nA [word]{.red}.',
    options: worker.options,
    parseOptions: { parseFrontmatter: true },
  };
  // Not a list of names, so that a feature fails.
  const broken = worker.send({ ...request, resources: { citations: { identifiers: 1 } } });
  assert.ok(broken.failure);
  assert.match(html(broken), /<h1.*A \[word\]\{\.red\}/s);
  const next = worker.send(request);
  assert.equal(next.failure, undefined);
  assert.match(html(next), /class="red">word</);
});

test('source events discard superseded reads, including during unload', async () => {
  const reads: ((source: string) => void)[] = [];
  const output: string[] = [];
  const updates = new SourceUpdates(
    () => new Promise((resolve) => reads.push(resolve)),
    async (_path, source) => {
      output.push(source);
    },
  );
  updates.changed('Note.md');
  const first = updates.flush();
  updates.changed('Note.md');
  const second = updates.flush();
  reads[1]('Newest');
  reads[0]('Stale');
  await Promise.all([first, second]);
  assert.deepEqual(output, ['Newest']);
  updates.changed('Note.md');
  const last = updates.flush();
  updates.dispose();
  reads[2]('Unloaded');
  await last;
  assert.deepEqual(output, ['Newest']);
});

test('cleanup restores owned changes and preserves changes installed by others', () => {
  const base = { run: () => 'original' };
  const owner = Object.create(base) as typeof base;
  const restore = replaceMethod(owner, 'run', () => 'plugin');
  assert.equal(owner.run(), 'plugin');
  restore();
  assert.equal(Object.hasOwn(owner, 'run'), false);
  const later = replaceMethod(owner, 'run', () => 'plugin');
  owner.run = () => 'another plugin';
  later();
  assert.equal(owner.run(), 'another plugin');
  const dom = new JSDOM('<p title="original">Text</p>');
  try {
    const node = dom.window.document.querySelector('p')!;
    const patch = new PresentationPatch();
    patch.attribute(node, 'title', 'plugin');
    patch.attribute(node, 'dir', 'rtl');
    node.setAttribute('title', 'another plugin');
    patch.restore();
    assert.equal(node.getAttribute('title'), 'another plugin');
    assert.equal(node.hasAttribute('dir'), false);
  } finally {
    dom.window.close();
  }
});

test('unmapped projection offsets cannot become source destinations', () => {
  const projection = {
    source: 'prefix data',
    segments: [{ from: 7, to: 11, origin: 50 }],
    range: { from: 50, to: 54 },
    section: { lineStart: 0, lineEnd: 0 },
  };
  assert.equal(sourceOffset(projection, 2), undefined);
  assert.equal(sourceOffset(projection, 7), 50);
  assert.equal(sourceOffset(projection, 9), 52);
});

test('unloading a rendered section cancels a pending read before it can decorate the DOM', async () => {
  const { RenderedDocuments } = await import('../src/app/controller');
  const { NumberingRegistry } = await import('../src/core/registry');
  const { DocumentService } = await import('../src/document/service');
  const { nativeSource } = await import('./native-source');
  const dom = new JSDOM('<article><ol><li>Item</li></ol></article>');
  const section = dom.window.document.querySelector('article')!;
  const html = section.innerHTML;
  const registry = new NumberingRegistry();
  let accept!: (value: { source: string; dirty: boolean }) => void;
  const snapshot = new Promise<{ source: string; dirty: boolean }>((resolve) => {
    accept = resolve;
  });
  const controller = new RenderedDocuments({
    registry,
    documents: new DocumentService(registry, { analyze: nativeSource }),
    readSnapshot: () => snapshot,
    resolveSection: () => undefined,
    async renderMarkdown() {
      throw new Error('Unexpected projection');
    },
  });
  const context = {
    docId: 'first',
    sourcePath: 'Example.md',
    getSectionInfo: () => null,
    addChild: (_child: unknown) => {},
  };
  try {
    const pending = controller.render(section, context as Parameters<typeof controller.render>[1]);
    controller.dispose();
    accept({ source: '---\nlang: fa\n---\n1. Item', dirty: false });
    await pending;
    assert.equal(section.innerHTML, html);
  } finally {
    controller.dispose();
    dom.window.close();
  }
});

test('Reading View reuses current native source and rereads when it changes during preparation', async () => {
  const { RenderedDocuments } = await import('../src/app/controller');
  const { DocumentService } = await import('../src/document/service');
  const { nativeSource } = await import('./native-source');
  const dom = new JSDOM('<article></article>');
  const section = dom.window.document.querySelector('article')!;
  const registry = new NumberingRegistry();
  const analyzed: string[] = [];
  const original = 'Rendered first.';
  const next = 'Changed during preparation.';
  let nativeText = original;
  let change = false;
  let reads = 0;
  const controller = new RenderedDocuments({
    registry,
    documents: new DocumentService(registry, {
      analyze(source) {
        analyzed.push(source);
        return nativeSource(source);
      },
    }),
    matchesPreview: (_path, _element, source) => source === nativeText,
    async prepare() {
      if (change) nativeText = next;
    },
    async readSnapshot() {
      reads++;
      return { source: nativeText, dirty: true };
    },
    resolveSection: () => undefined,
    async renderMarkdown() {
      throw Error('Unexpected projection');
    },
  });
  const context = {
    docId: 'first',
    sourcePath: 'Example.md',
    getSectionInfo: () => ({ text: nativeText, lineStart: 0, lineEnd: 0 }),
    addChild() {},
    frontmatter: undefined,
  };
  try {
    await controller.render(section, context);
    assert.equal(reads, 0);
    assert.deepEqual(analyzed, [original]);
    change = true;
    await controller.render(section, context);
    assert.ok(reads > 0);
    assert.deepEqual(analyzed, [original, next]);
  } finally {
    controller.dispose();
    dom.window.close();
  }
});
