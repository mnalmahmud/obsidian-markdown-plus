import { NativeBlocks } from '../core/native-blocks';
import type { NativeDocument, NativeSource, NativeNode } from '../core/syntax';
import { resolveDocument } from './resolve';
import type { NumberingRegistry } from '../core/registry';
import type { DocumentModel, BlockPlan } from '../core/types';

interface RenderedBlock {
  readonly html: string;
  readonly document: DocumentModel;
}
interface DocumentCompiler {
  analyze: NativeSource;
  prepare?(source: string): Promise<NativeDocument>;
  render?(source: string, root: NativeNode): { syntax: NativeDocument; html: string };
  configuration?(): unknown;
  environment?(source: string): unknown;
}
interface Revision {
  readonly source: string;
  readonly syntax: NativeDocument;
  readonly epoch: number;
  document?: DocumentModel;
  projections?: NativeBlocks;
  readonly rendered: Map<string, RenderedBlock>;
  bytes: number;
  leases: number;
}

/** Own source revisions, semantic results and compiled projections across all views. */
export class DocumentService {
  private readonly recent = new Map<string, Revision>();
  private readonly pending = new Map<string, Promise<DocumentModel>>();
  private readonly owners = new WeakMap<DocumentModel, Revision>();
  private signature = '';
  private bytes = 0;
  private epoch = 0;
  constructor(
    readonly numbering: NumberingRegistry,
    private native: DocumentCompiler,
  ) {}
  private validate() {
    const signature = JSON.stringify(this.native.configuration?.()) ?? '';
    if (signature !== this.signature) {
      this.clear();
      this.signature = signature;
    }
  }
  private trim() {
    const newest = [...this.recent.keys()].at(-1);
    for (const [source, revision] of this.recent) {
      if (this.recent.size <= 1 || (this.bytes <= 8 * 1024 * 1024 && this.recent.size <= 8)) break;
      if (revision.leases || source === newest) continue;
      this.bytes -= revision.bytes;
      this.recent.delete(source);
    }
  }
  private account(revision: Revision, bytes: number) {
    revision.bytes += bytes;
    if (this.recent.get(revision.source) === revision) {
      this.bytes += bytes;
      this.trim();
    }
  }
  private create(source: string, syntax: NativeDocument, epoch = this.epoch): Revision {
    return {
      source,
      syntax,
      epoch,
      rendered: new Map(),
      leases: 0,
      bytes: source.length * 2 + (syntax.bytes ?? source.length * 12),
    };
  }
  private remember(revision: Revision) {
    this.recent.set(revision.source, revision);
    this.bytes += revision.bytes;
    this.trim();
    return revision;
  }
  private found(source: string) {
    const revision = this.recent.get(source);
    if (revision) {
      this.recent.delete(source);
      this.recent.set(source, revision);
    }
    return revision;
  }
  private resolve(revision: Revision) {
    if (!revision.document) {
      const document = resolveDocument(
        revision.syntax.document,
        this.numbering,
        `${this.signature}/${revision.epoch}/${JSON.stringify(this.native.environment?.(revision.source))}`,
      );
      revision.document = document;
      this.owners.set(document, revision);
      this.account(
        revision,
        document.blocks.reduce((size, block) => size + block.signature.length * 2, 0) +
          [...new Set(document.blocks.map((block) => block.dependencies))].reduce(
            (size, value) => size + value.length * 2,
            0,
          ),
      );
    }
    return revision.document;
  }
  retain(document: DocumentModel) {
    const revision = this.owners.get(document);
    if (!revision) return () => {};
    revision.leases++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      revision.leases--;
      this.trim();
    };
  }
  analyze(source: string): DocumentModel {
    this.validate();
    return this.resolve(
      this.found(source) ?? this.remember(this.create(source, this.native.analyze(source))),
    );
  }
  prepare(source: string): Promise<DocumentModel> {
    this.validate();
    const revision = this.found(source);
    if (revision) return Promise.resolve(this.resolve(revision));
    if (!this.native.prepare) return Promise.resolve(this.analyze(source));
    const existing = this.pending.get(source);
    if (existing) return existing;
    const epoch = this.epoch;
    const task: Promise<DocumentModel> = this.native
      .prepare(source)
      .then((syntax) => {
        const current = epoch === this.epoch && this.pending.get(source) === task;
        const revision = current
          ? (this.found(source) ?? this.remember(this.create(source, syntax)))
          : this.create(source, syntax, epoch);
        return this.resolve(revision);
      })
      .finally(() => {
        if (this.pending.get(source) === task) this.pending.delete(source);
      });
    this.pending.set(source, task);
    return task;
  }
  invalidate(matches: (source: string) => boolean) {
    for (const [source, revision] of this.recent)
      if (matches(source)) {
        this.bytes -= revision.bytes;
        this.recent.delete(source);
      }
    // Identity of each request, rather than a global counter, rejects stale work.
    // Unrelated pending documents remain eligible for caching.
    for (const source of this.pending.keys()) if (matches(source)) this.pending.delete(source);
  }
  clear(): void {
    this.recent.clear();
    this.pending.clear();
    this.bytes = 0;
    this.epoch++;
  }
  renderBlock(document: DocumentModel, markup: BlockPlan): RenderedBlock {
    const revision = this.owners.get(document);
    if (!revision || !this.native.render) throw Error('Native block compilation is unavailable');
    const key = `${markup.from}:${markup.to}:${!!markup.previewAfter}`;
    const known = revision.rendered.get(key);
    if (known) return known;
    revision.projections ??= new NativeBlocks(revision.syntax, document);
    const compiled = this.native.render(document.source, revision.projections.block(markup));
    const result = {
      html: compiled.html,
      document: resolveDocument(compiled.syntax.document, this.numbering, document.environment),
    };
    revision.rendered.set(key, result);
    this.account(revision, compiled.html.length * 2 + (compiled.syntax.bytes ?? 0));
    return result;
  }
}
