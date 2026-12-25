import { readFileSync, existsSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { nativeSectionHtml, type NativeSource, type NativeSections } from '../src/core/syntax';
import type { NativeNode } from '../src/core/syntax';
import { resolveDocument } from '../src/document/resolve';
import { NumberingRegistry } from '../src/core/registry';
import type { NumberingState } from '../src/core/types';
import type { CitationEnvironment } from '../src/document/citations';

// Execute the installed worker in a VM. No copied parser or alternate grammar is maintained.
const candidates = [
  '/opt/Obsidian/resources/obsidian.asar',
  '/Applications/Obsidian.app/Contents/Resources/obsidian.asar',
];
const path = process.env.OBSIDIAN_ASAR ?? candidates.find((path) => existsSync(path));
if (!path || !existsSync(path))
  throw Error('Native parser tests require Obsidian. Set OBSIDIAN_ASAR to its obsidian.asar file.');
const archive = readFileSync(path),
  header = JSON.parse(archive.subarray(16, 16 + archive.readUInt32LE(12)).toString());
const entry = header.files['worker.js'],
  from = 8 + archive.readUInt32LE(4) + Number(entry.offset);
const workerCode = archive.subarray(from, from + entry.size).toString();
let response: unknown;
const scope = createContext({
  TextEncoder,
  TextDecoder,
  structuredClone,
  console,
  postMessage: (value: unknown) => {
    response = value;
  },
});
scope.self = scope;
runInContext(workerCode, scope, {
  filename: 'obsidian-worker.js',
});
runInContext(readFileSync('build/tests/native-engine.js', 'utf8'), scope, {
  filename: 'extended-markdown-native-engine.js',
});
let citations: CitationEnvironment | undefined;
let previous: NumberingState | undefined;
const engine = scope.ExtendedMarkdownNative.installNativeSemantics(
  (source: string) => {
    response = undefined;
    scope.onmessage({
      data: { parseSections: source, options: { breaks: true, commonmark: true } },
    });
    return response;
  },
  () => ({ smartPunctuation: false }),
  () => ({ citations, previous }),
);
export const nativeSource: NativeSource = (source) => engine.analyze(source);
export const nativeRender = (source: string, tree: NativeNode) =>
  engine.render(source, tree) as { syntax: ReturnType<NativeSource>; html: string };

export function nativeHtml(source: string): string {
  engine.analyze(source);
  return nativeSectionHtml(response as NativeSections).join('');
}

export const analyze = (source: string, registry: NumberingRegistry) =>
  resolveDocument(nativeSource(source).document, registry);
/** Analyze a note that goes on from where another one stopped counting. */
export function analyzeAfter(state: NumberingState | undefined, source: string) {
  previous = state;
  try {
    const { document } = nativeSource(source);
    return {
      end: document.numberingEnd,
      model: resolveDocument(document, new NumberingRegistry()),
    };
  } finally {
    previous = undefined;
  }
}
export function nativeCitations(source: string, environment: CitationEnvironment) {
  citations = environment;
  try {
    const syntax = engine.analyze(source);
    return { syntax, html: nativeSectionHtml(response as NativeSections).join('') };
  } finally {
    citations = undefined;
  }
}

export const analyzeCitations = (source: string, environment: CitationEnvironment) =>
  resolveDocument(nativeCitations(source, environment).syntax.document, new NumberingRegistry());

/** Exercise the distributed owned-worker protocol with the original native worker. */
export function nativeWorkerSession(extended = true, workerPath = 'build/tests/native-worker.js') {
  let response: any;
  let parses = 0;
  const scope = createContext({
    TextEncoder,
    TextDecoder,
    structuredClone,
    console,
    postMessage: (value: unknown) => {
      response = value;
    },
  });
  scope.self = scope;
  scope.importScripts = () => {
    runInContext(workerCode, scope);
    const receive = scope.onmessage;
    scope.onmessage = (event: { data: { parseSections?: string } }) => {
      if (typeof event.data.parseSections === 'string') parses++;
      receive(event);
    };
  };
  if (extended) runInContext(readFileSync(workerPath, 'utf8'), scope);
  else scope.importScripts();
  const options = { breaks: true, commonmark: true };
  const send = (data: unknown) => {
    response = undefined;
    scope.onmessage({ data });
    return response;
  };
  if (extended) {
    const ready = send({ path: 'worker.js', options });
    if (!ready?.ready) throw Error(JSON.stringify(ready));
  }
  return { options, send, parses: () => parses };
}
