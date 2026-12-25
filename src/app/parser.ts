import type { createFrontmatterReader } from '../core/frontmatter';
import type { NativeDocument, NativeNode } from '../core/syntax';
import { dataProperty, replaceMethod, type NativeFunction } from '../core/hooks';
import type { SyntaxOptions, SyntaxResources } from '../document/feature';
import { installNativeSemantics } from './pipeline';
import type { NativeSections } from '../core/syntax';

declare const NATIVE_WORKER_SOURCE: string;

interface ParseRequest {
  parseSections: string;
  options: Record<string, unknown>;
  parseOptions?: { parseFrontmatter?: boolean };
  markdownPlus?: SyntaxOptions;
  resources?: SyntaxResources;
}

function reply(target: Worker, data: NativeSections) {
  // Match Worker timing: never reply on the postMessage call stack.
  window.setTimeout(() => target.dispatchEvent(new MessageEvent('message', { data })), 0);
}

const unloaded = Error('Native worker unloaded'),
  /** The worker stopped on another note, so this request can go to a new one. */
  replaced = Error('Native worker replaced');

class NativeWorker {
  private readonly worker: Worker;
  private readonly url: string;
  stopped?: Error;
  /** False until the worker has found Obsidian's parser. */
  started = false;
  private pending?: {
    resolve(value: unknown): void;
    reject(error: unknown): void;
    timer: number;
  };
  private readonly ready: Promise<void>;
  private tail = Promise.resolve();
  constructor(
    path: string,
    options: Record<string, unknown>,
    private post: Worker['postMessage'],
  ) {
    const target = new URL(path, window.location.href).href;
    this.url = URL.createObjectURL(new Blob([NATIVE_WORKER_SOURCE], { type: 'text/javascript' }));
    try {
      this.worker = new Worker(this.url);
    } catch (error) {
      URL.revokeObjectURL(this.url);
      throw error;
    }
    this.worker.onmessage = (event) => this.finish(undefined, event.data);
    this.worker.onerror = (event) => this.fail(Error(event.message || 'Native worker failed'));
    this.ready = this.exchange({ path: target, options }).then((value) => {
      URL.revokeObjectURL(this.url);
      if (!(value as { ready?: boolean })?.ready)
        throw Error(`Native worker discovery failed: ${JSON.stringify(value)}`);
      this.started = true;
    });
    void this.ready.catch(() => {});
  }
  private finish(error?: unknown, value?: unknown) {
    const pending = this.pending;
    if (!pending) return;
    this.pending = undefined;
    window.clearTimeout(pending.timer);
    if (error === undefined) pending.resolve(value);
    else pending.reject(error);
  }
  /** Only the current request fails. */
  private fail(error: Error) {
    this.finish(error);
    this.dispose(replaced);
  }
  private exchange(message: unknown): Promise<unknown> {
    if (this.stopped) return Promise.reject(this.stopped);
    return new Promise((resolve, reject) => {
      this.pending = {
        resolve,
        reject,
        timer: window.setTimeout(() => this.fail(Error('Native worker timed out')), 30000),
      };
      try {
        Reflect.apply(this.post, this.worker, [message]);
      } catch (error) {
        this.finish(error);
      }
    });
  }
  parse<T>(
    message:
      | ParseRequest
      | {
          analyzeSource: string;
          markdownPlus: SyntaxOptions;
          resources?: SyntaxResources;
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
  dispose(error = unloaded) {
    this.stopped = error;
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
  options: () => SyntaxOptions,
  readFrontmatter: ReturnType<typeof createFrontmatterReader>,
  resources: {
    current: (tree: NativeNode) => SyntaxResources;
    prepare(source: string): Promise<SyntaxResources>;
  },
) {
  const sync = (renderer as { prototype?: { parseSync?: NativeFunction } })?.prototype?.parseSync;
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
    options,
    resources.current,
    readFrontmatter,
    (error) => report(`This note is shown without extended syntax: ${String(error)}`),
  );
  const prototype = window.Worker?.prototype,
    post = dataProperty(prototype, 'postMessage') as Worker['postMessage'] | undefined;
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
  const request = async <T>(message: Parameters<NativeWorker['parse']>[0]): Promise<T> => {
    for (;;) {
      let selected: NativeWorker | undefined;
      try {
        selected = worker ??= new NativeWorker('worker.js', semantics.options, post);
        return await selected.parse<T>(message);
      } catch (error) {
        if (selected === worker) {
          workerFailed = !selected?.started;
          if (workerFailed) selected?.dispose();
          if (selected?.stopped) worker = undefined;
        }
        if (error !== replaced || workerFailed) throw error;
      }
    }
  };
  const hooked = function (this: Worker, ...args: unknown[]) {
    const message = args[0];
    const source =
      message && typeof message === 'object'
        ? (Object.getOwnPropertyDescriptor(message, 'parseSections')?.value as unknown)
        : undefined;
    const parserOptions =
      message && typeof message === 'object'
        ? (Object.getOwnPropertyDescriptor(message, 'options')?.value as unknown)
        : undefined;
    if (
      !semantics.active ||
      typeof source !== 'string' ||
      parserOptions !== semantics.options ||
      (args.length > 1 && args[1] !== undefined)
    )
      return void Reflect.apply(post, this, args);
    // Match postMessage's immediate snapshot semantics before awaiting readiness
    // or another parse. Transfer-bearing messages stay on the native transport.
    const snapshot = structuredClone(message) as ParseRequest;
    const waiting = { target: this, args: [snapshot, ...args.slice(1)] };
    pending.add(waiting);
    void (async () => {
      let result: NativeSections;
      try {
        const prepared = await resources.prepare(source);
        if (!pending.has(waiting)) return;
        if (workerFailed) result = invoke(source, snapshot.parseOptions);
        else {
          const sections = await request<NativeSections & { failure?: string }>({
            ...snapshot,
            markdownPlus: options(),
            resources: structuredClone(prepared),
          });
          if (sections.failure)
            report(`This note is shown without extended syntax: ${sections.failure}`);
          result = sections;
        }
      } catch (error) {
        if (!pending.has(waiting)) return;
        report(`Native worker: ${String(error)}`);
        const parse = () => invoke(source, snapshot.parseOptions);
        // The note that stopped the worker would also stop the app.
        result = workerFailed ? parse() : semantics.plain(parse);
      }
      if (!pending.delete(waiting)) return;
      reply(waiting.target, result);
    })().catch((error) => {
      report(`Native worker request: ${String(error)}`);
      if (pending.delete(waiting)) replay(waiting);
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
    async analyzeAsync(source: string, given?: SyntaxResources): Promise<NativeDocument> {
      if (!semantics.active) throw Error('Native analysis is unavailable');
      const prepared = given ?? (await resources.prepare(source));
      if (workerFailed) return semantics.analyze(source);
      try {
        const result = await request<{ syntax?: NativeDocument; error?: string }>({
          analyzeSource: source,
          markdownPlus: options(),
          resources: structuredClone(prepared),
        });
        if (!result.syntax) throw Error(result.error ?? 'Native analysis returned no syntax');
        return result.syntax;
      } catch (error) {
        if (!semantics.active || error === unloaded)
          throw new DOMException('Analysis superseded', 'AbortError');
        if (!workerFailed) throw error;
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
