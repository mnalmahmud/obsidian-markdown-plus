import { mkdirSync, writeFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { MessageChannel } from 'node:worker_threads';
import { serialize } from 'node:v8';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { nativeWorkerSession, analyzeCitations } from '../native-source';
import { documentCitations, formatCitations } from '../../src/features/citations/engine';

const output = process.env.PROFILE_OUTPUT ?? 'build/profile';
const sizes = [50, 250, 500];
const samples = 7;
const measure = async (run: (i: number) => unknown) => {
  await run(-1);
  const ms = [];
  for (let i = 0; i < samples; i++) {
    const start = performance.now();
    await run(i);
    ms.push(performance.now() - start);
  }
  ms.sort((a, b) => a - b);
  return { median: ms[Math.floor(ms.length / 2)], min: ms[0], max: ms.at(-1) };
};
const check = <T>(result: T): T => {
  assert.ok(
    result && !(result as { error?: string }).error,
    String((result as { error?: string } | undefined)?.error),
  );
  return result;
};
function transfer(payload: unknown) {
  const { port1, port2 } = new MessageChannel();
  return new Promise<void>((resolve, reject) => {
    port2.once('message', () => {
      port1.close();
      port2.close();
      resolve();
    });
    port2.once('messageerror', reject);
    port1.postMessage(payload);
  });
}
function retainedBatchBytes(payload: unknown) {
  if (!globalThis.gc) return undefined;
  const count = 5;
  globalThis.gc();
  const before = process.memoryUsage().heapUsed;
  const retained = Array.from({ length: count }, () => structuredClone(payload));
  globalThis.gc();
  const added = process.memoryUsage().heapUsed - before;
  assert.equal(retained.length, count);
  return Math.round(added / count);
}
const native = nativeWorkerSession(false),
  plugin = nativeWorkerSession(true, process.env.PROFILE_WORKER);
const document = (sections: number) =>
  Array.from(
    { length: sections },
    (_, i) =>
      `## Entry ${i}\n\n![Image ${i}](image.svg){#fig:f${i}}\n\nSee [@fig:f${i}] and note^[Entry details.].\n\n1. First\n2. Second\n\n`,
  ).join('');
const render = (host: typeof native, source: string) =>
  check(
    host.send({
      parseSections: source,
      options: host.options,
      parseOptions: { parseFrontmatter: true },
    }),
  );
const analyze = (source: string) => check(plugin.send({ analyzeSource: source }));
const bibliography = Array.from({ length: 500 }, (_, i) => ({
  id: 'item' + i,
  type: 'book' as const,
  title: 'Study ' + i,
  author: [{ family: 'Researcher ' + i, given: 'A.' }],
  issued: { 'date-parts': [[2020 + (i % 5)]] as [[number]] },
}));
const citationSource = Array.from(
  { length: 120 },
  (_, i) => `A claim [@item${i}, p. ${i + 1}].\n\n`,
).join('');
const citationResults: object[] = [];
const parsing: object[] = [];
const inspector = new Session();
inspector.connect();
mkdirSync(output, { recursive: true });
await inspector.post('Profiler.enable');
async function capture(name: string, run: () => Promise<void>) {
  await inspector.post('Profiler.start');
  try {
    await run();
  } finally {
    const { profile } = await inspector.post('Profiler.stop');
    writeFileSync(`${output}/${name}.cpuprofile`, JSON.stringify(profile));
  }
}
await capture('parsing', async () => {
  for (const size of sizes) {
    const source = document(size);
    const request = (group: string, i: number) => source + `End ${group} ${i}.\n`;
    const stockPreview = await measure((i) => render(native, request('stock', i)));
    const preview = await measure((i) => render(plugin, request('preview', i)));
    const coldAnalysis = await measure((i) => analyze(request('cold', i)));
    const warm = request('cache', 0);
    const rendered = render(plugin, warm);
    const matchedAnalysis = await measure(() => analyze(warm));
    const result = analyze(warm);
    assert.ok(result.syntax?.document && rendered.sections.length);
    const transferAnalysis = await measure(() => transfer(result));
    const transferSections = await measure(() => transfer(rendered));
    const { tree, document: facts } = result.syntax;
    parsing.push({
      sections: size,
      sourceBytes: Buffer.byteLength(source),
      stockPreview,
      preview,
      coldAnalysis,
      matchedAnalysis,
      transferAnalysis,
      transferSections,
      clonedPayloadHeapBytes: retainedBatchBytes(result),
      serializedBytes: {
        analysis: serialize(result).length,
        tree: serialize(tree).length,
        facts: serialize(facts).length,
        sections: serialize(rendered).length,
      },
    });
  }
});
if (process.env.PROFILE_PART !== 'parser')
  await capture('citations', async () => {
    for (const style of ['apa', 'ieee', 'chicago']) {
      const noteStyle = style === 'chicago';
      const model = analyzeCitations(citationSource, {
        noteStyle,
        identifiers: bibliography.map((item) => item.id),
        terms: {},
      });
      const requests = documentCitations(model, noteStyle);
      assert.equal(requests.length, 120);
      const format = (uncited: string[]) =>
        formatCitations(requests, bibliography, { style, uncited });
      assert.deepEqual(format([]).missing, []);
      citationResults.push({
        style,
        requests: requests.length,
        bibliography: bibliography.length,
        citedOnly: await measure(() => format([])),
        includeUncited: await measure(() => format(['*'])),
      });
    }
  });
inspector.disconnect();
const report = {
  node: process.version,
  v8: process.versions.v8,
  archive: process.env.OBSIDIAN_ASAR,
  worker: process.env.PROFILE_WORKER,
  samples,
  scope:
    'Original Obsidian parser on Node V8. Worker handler timings are synchronous. MessageChannel measures actual structured-clone round trips on a quiescent local channel, not Electron queue or paint latency.',
  parsing,
  citations: citationResults,
};
writeFileSync(`${output}/report.json`, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
