import type { createFrontmatterReader } from '../core/frontmatter';
import type { CitationEnvironment } from '../features/citations/types';
import type { NativeDocument, NativeNode } from '../core/syntax';
import type { FeatureFlags } from '../core/features';
import { replaceMethod } from '../core/hooks';
import { installNativeSemantics } from '../document/pipeline';
import type { NativeSections } from '../core/syntax';

declare const NATIVE_WORKER_SOURCE: string;

interface ParseRequest {
  parseSections: string;
  options: Record<string, unknown>;
  parseOptions?: { parseFrontmatter?: boolean };
  extendedMarkdown?: FeatureFlags;
  citationEnvironment?: CitationEnvironment;
}

function reply(target: Worker, data: NativeSections) {
  // Match Worker timing: never reply on the postMessage call stack.
  setTimeout(() => target.dispatchEvent(new MessageEvent('message', { data })), 0);
}

class NativeWorker {
  private readonly worker: Worker;
  private readonly url: string;
  private stopped = false;
  private pending?: {
    resolve(value: unknown): void;
    reject(error: unknown): void;
    timer: ReturnType<typeof setTimeout>;
  };
  private readonly ready: Promise<void>;
  private tail = Promise.resolve();
  constructor(
    path: string,
    options: Record<string, unknown>,
    private post: Worker['postMessage'],
  ) {
    const target = new URL(path, document.baseURI).href;
    this.url = URL.createObjectURL(new Blob([NATIVE_WORKER_SOURCE], { type: 'text/javascript' }));
    try {
      this.worker = new Worker(this.url);
    } catch (error) {
      URL.revokeObjectURL(this.url);
      throw error;
    }
    this.worker.onmessage = (event) => this.finish(undefined, event.data);
    this.worker.onerror = (event) => this.dispose(Error(event.message || 'Native worker failed'));
    this.ready = this.exchange({ path: target, options }).then((value) => {
      URL.revokeObjectURL(this.url);
      if (!(value as { ready?: boolean })?.ready)
        throw Error(`Native worker discovery failed: ${JSON.stringify(value)}`);
    });
    void this.ready.catch(() => {});
  }
  private finish(error?: unknown, value?: unknown) {
    const pending = this.pending;
    if (!pending) return;
    this.pending = undefined;
    clearTimeout(pending.timer);
    if (error === undefined) pending.resolve(value);
    else pending.reject(error);
  }
  private exchange(message: unknown): Promise<unknown> {
    if (this.stopped) return Promise.reject(Error('Native worker unloaded'));
    return new Promise((resolve, reject) => {
      this.pending = {
        resolve,
        reject,
        timer: setTimeout(() => this.finish(Error('Native worker timed out')), 30000),
      };
      try {
        Reflect.apply(this.post, this.worker, [message]);
      } catch (error) {
        this.finish(error);
      }
    });
  }
  parse<T = NativeSections>(
    message:
      | ParseRequest
      | {
          analyzeSource: string;
          extendedMarkdown: FeatureFlags;
          citationEnvironment?: CitationEnvironment;
        },
  ): Promise<T> {
    const task = this.tail.then(async () => {
      await this.ready;
      const result = await this.exchange(message);
      if (!result) throw Error('Native worker returned no result');
      return result as T;
    });
    this.tail = task.then(
      () => {},
      () => {},
    );
    return task;
  }
  dispose(error = Error('Native worker unloaded')) {
    this.stopped = true;
    this.finish(error);
    this.worker.onmessage = this.worker.onerror = null;
    this.worker.terminate();
    URL.revokeObjectURL(this.url);
  }
}

/** Keep native preview scheduling; intercept only its exact worker request protocol. */
export function installNativeParser(
  renderer: unknown,
  report: (message: string) => void,
  features: () => FeatureFlags,
  readFrontmatter: ReturnType<typeof createFrontmatterReader>,
  citations?: {
    environment(tree: NativeNode): CitationEnvironment | undefined;
    prepare(source: string): Promise<CitationEnvironment | undefined>;
  },
) {
  const sync = (renderer as { prototype?: { parseSync?: Function } })?.prototype?.parseSync;
  if (typeof sync !== 'function') throw Error('Native preview parser entry point is unavailable');
  const invoke = (source: string, parseOptions?: ParseRequest['parseOptions']) => {
    let result: NativeSections | undefined;
    Reflect.apply(
      sync,
      {
        text: source,
        parseFrontmatter: parseOptions?.parseFrontmatter,
        parseFinish: (_source: string, data: NativeSections) => {
          result = data;
        },
      },
      [],
    );
    if (!result) throw Error('Native parser returned no result');
    return result;
  };
  const semantics = installNativeSemantics(
    (source) => invoke(source, { parseFrontmatter: true }),
    features,
    citations?.environment,
    readFrontmatter,
  );
  const prototype = globalThis.Worker?.prototype,
    post = prototype?.postMessage;
  if (typeof post !== 'function') {
    semantics.dispose();
    throw Error('Native worker transport is unavailable');
  }
  type Request = { target: Worker; args: unknown[] };
  const pending = new Set<Request>();
  const replay = (request: Request) => {
    try {
      Reflect.apply(post, request.target, request.args);
    } catch (error) {
      report(`Native worker transport failed; using the synchronous parser: ${String(error)}`);
      try {
        const message = request.args[0] as ParseRequest;
        const result = invoke(message.parseSections, message.parseOptions);
        reply(request.target, result);
      } catch (error) {
        report(`Native worker request could not be settled: ${String(error)}`);
      }
    }
  };
  let worker: NativeWorker | undefined,
    workerFailed = false;
  const hooked = function (this: Worker, ...args: unknown[]) {
    const message = args[0];
    const source =
      message && typeof message === 'object'
        ? Object.getOwnPropertyDescriptor(message, 'parseSections')?.value
        : undefined;
    const options =
      message && typeof message === 'object'
        ? Object.getOwnPropertyDescriptor(message, 'options')?.value
        : undefined;
    if (
      !semantics.active ||
      typeof source !== 'string' ||
      options !== semantics.options ||
      (args.length > 1 && args[1] !== undefined)
    )
      return Reflect.apply(post, this, args);
    // Match postMessage's immediate snapshot semantics before awaiting readiness
    // or another parse. Transfer-bearing messages stay on the native transport.
    const snapshot = structuredClone(message) as ParseRequest;
    const request = { target: this, args: [snapshot, ...args.slice(1)] };
    pending.add(request);
    void (async () => {
      let result: NativeSections;
      try {
        const citationEnvironment = citations ? await citations.prepare(source) : undefined;
        if (!pending.has(request)) return;
        if (workerFailed) result = invoke(source, snapshot.parseOptions);
        else {
          worker ??= new NativeWorker('worker.js', snapshot.options, post);
          result = await worker.parse({
            ...snapshot,
            extendedMarkdown: structuredClone(features()),
            ...(citationEnvironment
              ? { citationEnvironment: structuredClone(citationEnvironment) }
              : {}),
          });
        }
      } catch (error) {
        if (!pending.has(request)) return;
        workerFailed = true;
        worker?.dispose();
        report(`Native worker unavailable; using the native synchronous parser: ${String(error)}`);
        result = invoke(source, snapshot.parseOptions);
      }
      if (!pending.delete(request)) return;
      reply(request.target, result);
    })().catch((error) => {
      report(`Native worker request: ${String(error)}`);
      if (pending.delete(request)) replay(request);
    });
  };
  let restore: () => void;
  try {
    restore = replaceMethod(prototype, 'postMessage', hooked);
  } catch (error) {
    semantics.dispose();
    throw error;
  }
  return {
    analyze: semantics.analyze,
    async analyzeAsync(source: string): Promise<NativeDocument> {
      if (!semantics.active) throw Error('Native analysis is unavailable');
      const environment = citations ? await citations.prepare(source) : undefined;
      if (workerFailed) return semantics.analyze(source);
      let selected: NativeWorker | undefined;
      try {
        selected = worker ??= new NativeWorker('worker.js', semantics.options, post);
        const result = await worker.parse<{ syntax?: NativeDocument; error?: string }>({
          analyzeSource: source,
          extendedMarkdown: structuredClone(features()),
          citationEnvironment: environment && structuredClone(environment),
        });
        if (!result.syntax) throw Error(result.error ?? 'Native analysis returned no syntax');
        return result.syntax;
      } catch (error) {
        if (!semantics.active || (selected && selected !== worker))
          throw new DOMException('Analysis superseded', 'AbortError');
        workerFailed = true;
        worker?.dispose();
        report(
          `Native analysis worker unavailable; using the synchronous parser: ${String(error)}`,
        );
        return semantics.analyze(source);
      }
    },
    render: semantics.render,
    refresh() {
      worker?.dispose();
      worker = undefined;
      workerFailed = false;
      for (const request of pending) {
        pending.delete(request);
        const message = request.args[0] as ParseRequest;
        reply(request.target, invoke(message.parseSections, message.parseOptions));
      }
    },
    get options() {
      return semantics.options;
    },
    get active() {
      return semantics.active;
    },
    dispose() {
      semantics.dispose();
      restore();
      worker?.dispose();
      // Native callers still own their pending promises. Replay each request
      // through its original worker so unload cannot strand a preview.
      for (const request of pending) {
        pending.delete(request);
        replay(request);
      }
    },
  };
}
