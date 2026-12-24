import {
  Notice,
  type App,
  type CachedMetadata,
  type DataWriteOptions,
  type Plugin,
  type TFile,
} from 'obsidian';
import { dataProperty, replaceMethod } from '../core/hooks';
import {
  extractionFootnotes,
  FootnoteExtractionError,
  mergeFootnoteIds,
  referenceCounts,
} from '../features/footnotes/extraction';
import { appendDefinitions } from '../features/footnotes/clipboard-text';
import type { AnalyzeDocument } from './rename';

type ComposerFiles = App['fileManager'] & {
  app: App;
  insertIntoFile(file: TFile, text: string, placement: Placement): Promise<void>;
  runAsyncLinkUpdate(run: (links: unknown) => Promise<void>): Promise<void>;
};

type Placement = 'append' | 'prepend';
type Edit = (text: string) => string;
function scoped<T extends object>(original: T, methods: Partial<T>): T {
  return Object.create(
    original,
    Object.fromEntries(Object.entries(methods).map(([name, value]) => [name, { value }])),
  );
}
interface NoteComposer {
  app: App;
  extractSection(
    source: TFile,
    destination: TFile,
    from: number,
    to: number,
    placement: Placement,
  ): Promise<void>;
  rewriteLinksForDestination(
    content: string,
    metadata: CachedMetadata,
    source: TFile,
    destination: TFile,
    from: number,
    to: number,
  ): string;
}

export function installFootnoteExtraction(
  plugin: Plugin,
  analyze: AnalyzeDocument,
  enabled: () => boolean,
) {
  const app = plugin.app as App & {
    internalPlugins?: { getEnabledPluginById?(id: string): unknown };
  };
  let dispose: (() => void) | undefined;
  let installed: unknown;
  let stopped = false;
  const install = () => {
    if (stopped) return;
    const composer = app.internalPlugins?.getEnabledPluginById?.('note-composer') as
      NoteComposer | undefined;
    if (composer === installed) return;
    dispose?.();
    dispose = undefined;
    installed = composer;
    const extract = dataProperty(composer, 'extractSection');
    const manager = app.fileManager as ComposerFiles;
    const insert = dataProperty(manager, 'insertIntoFile');
    const updateLinks = dataProperty(manager, 'runAsyncLinkUpdate');
    const rewrite = dataProperty(composer, 'rewriteLinksForDestination');
    if (
      !composer ||
      composer.app !== app ||
      typeof extract !== 'function' ||
      extract.length !== 5 ||
      typeof insert !== 'function' ||
      insert.length !== 2 ||
      typeof updateLinks !== 'function' ||
      updateLinks.length !== 1 ||
      typeof rewrite !== 'function' ||
      rewrite.length !== 6
    )
      return;
    try {
      dispose = replaceMethod(
        composer,
        'extractSection',
        async function (this: NoteComposer, ...args) {
          if (!enabled() || this !== composer) return extract.apply(this, args);
          const [source, destination, from, to] = args;
          const vault = app.vault;
          let baseline = '';
          let plan: ReturnType<typeof extractionFootnotes> | undefined;
          const readModel = (text: string) => {
            const model = analyze(text);
            if (!model)
              throw new FootnoteExtractionError('Could not read footnotes for this extraction.');
            return model;
          };
          const notify = (error: unknown) => {
            if (!(error instanceof FootnoteExtractionError)) throw error;
            new Notice(error.message);
          };
          const scopedVault = scoped(vault, {
            async cachedRead(file: TFile) {
              const text = await vault.cachedRead(file);
              if (file === source && text.includes('[^')) {
                baseline = text;
                plan = extractionFootnotes(readModel(text), { from, to });
              }
              return text;
            },
            process(file: TFile, update: Edit, options?: DataWriteOptions) {
              if (file !== source || !plan?.carried.length)
                return vault.process(file, update, options);
              const retained = plan.retained;
              return vault.process(
                file,
                (text) => {
                  if (text !== baseline)
                    throw new FootnoteExtractionError(
                      'The source changed during extraction. Its text was kept and the destination received a copy.',
                    );
                  const edited = update(text);
                  if (!retained.length) return edited;
                  const result = appendDefinitions(
                    edited,
                    retained.map((def) => text.slice(def.from, def.to)),
                  );
                  const model = readModel(result);
                  if (
                    retained.some(({ id }) => {
                      const def = model.indexes.definitions.get(id);
                      return !def || def.ambiguous || def.from < edited.length;
                    })
                  )
                    throw new FootnoteExtractionError(
                      'Could not preserve shared footnotes in the source note. The source was kept.',
                    );
                  return result;
                },
                options,
              );
            },
          });
          const scopedManager = scoped(manager, {
            runAsyncLinkUpdate(run: Parameters<ComposerFiles['runAsyncLinkUpdate']>[0]) {
              return updateLinks.call(manager, async (links: unknown) => {
                try {
                  await run(links);
                } catch (error) {
                  notify(error);
                }
              });
            },
            async insertIntoFile(file: TFile, payload: string, placement: Placement) {
              if (file !== destination || !plan?.carried.length)
                return insert.call(manager, file, payload, placement);
              const current = await vault.cachedRead(file);
              if ((await vault.cachedRead(source)) !== baseline)
                throw new FootnoteExtractionError('The source changed. Try extracting again.');
              const metadata = app.metadataCache.getFileCache(source);
              const external = plan.carried.filter((def) => def.from < from || def.to > to);
              const augmented = appendDefinitions(
                payload,
                external.map((def) => {
                  const text = baseline.slice(def.from, def.to);
                  return metadata
                    ? rewrite.call(composer, text, metadata, source, destination, def.from, def.to)
                    : text;
                }),
              );
              const incoming = readModel(augmented);
              const incomingRefs = referenceCounts(incoming.namedFootnoteReferences ?? []);
              if (
                plan.carried.some(({ id }) => {
                  const def = incoming.indexes.definitions.get(id);
                  return (
                    !def ||
                    def.ambiguous ||
                    (incomingRefs.get(id) ?? 0) < (plan!.selected.get(id) ?? 0)
                  );
                })
              )
                throw new FootnoteExtractionError(
                  'Could not include all required footnotes in the destination.',
                );
              const merged = mergeFootnoteIds(incoming, readModel(current));
              const destinationVault = scoped(vault, {
                process(target: TFile, update: Edit, options?: DataWriteOptions) {
                  return vault.process(
                    target,
                    (text) => {
                      if (text !== current)
                        throw new FootnoteExtractionError(
                          'The destination changed. Try extracting again.',
                        );
                      const result = update(text);
                      const model = readModel(result);
                      const refs = referenceCounts(model.namedFootnoteReferences ?? []);
                      if (
                        [...merged.definitions].some(([id, count]) => {
                          const def = model.indexes.definitions.get(id);
                          return !def || def.ambiguous || (refs.get(id) ?? 0) !== count;
                        })
                      )
                        throw new FootnoteExtractionError(
                          'Could not include all required footnotes in the destination.',
                        );
                      return result;
                    },
                    options,
                  );
                },
              });
              // Let the original insertion merge frontmatter and apply its native placement rules.
              const receiver = scoped(manager, { app: scoped(app, { vault: destinationVault }) });
              return insert.call(receiver, file, merged.text, placement);
            },
          });
          const receiver = scoped(this, {
            app: scoped(app, { vault: scopedVault, fileManager: scopedManager }),
          });
          try {
            await extract.apply(receiver, args);
          } catch (error) {
            notify(error);
          }
        },
      );
    } catch {
      // Leave Note Composer's existing behavior in place if another integration owns it.
    }
  };
  app.workspace.onLayoutReady(install);
  plugin.registerEvent(app.workspace.on('layout-change', install));
  plugin.register(() => {
    stopped = true;
    dispose?.();
  });
}
