import { getFrontMatterInfo, type App, TFile } from 'obsidian';
import type { createFrontmatterReader } from '../../core/frontmatter';
import type { NativeNode } from '../../core/syntax';
import type { CitationResources } from './types';
import type { Settings } from '../../preferences';
import type { DocumentModel } from '../../core/types';
import { documentCitations } from './order';
import type { CitationResult, formatCitations } from './engine';
import terms from '../../generated/citation-terms.json';

const citationYaml = (source: string) =>
  getFrontMatterInfo(source.replace(/^\uFEFF/, ''))
    .frontmatter.replace(/\r\n/g, '\n')
    .replace(/\n$/, '');
export class CitationResourcesStore {
  private cache = new Map<
    string,
    {
      files: Set<string>;
      revision: number;
      resources?: CitationResources;
      settled?: boolean;
      pending: Promise<CitationResources | undefined>;
    }
  >();
  private stopped = false;
  private serial = 0;
  private formatter?: typeof formatCitations;
  private formatted = new WeakMap<DocumentModel, CitationResult>();
  private indexes = new Map<string, CitationResult>();
  constructor(
    private app: App,
    private readFrontmatter: ReturnType<typeof createFrontmatterReader>,
    private settings: () => Settings,
    private changed: (key: string) => void,
    private report: (message: string) => void,
  ) {}
  environment(tree: NativeNode) {
    if (!this.settings().features.citations) return;
    const yaml = tree.children?.find((node) => node.type === 'yaml')?.value ?? '',
      key = this.key(yaml),
      found = this.cache.get(key);
    const hasCitation = (node: NativeNode): boolean =>
      !!node.citation || !!node.children?.some(hasCitation);
    if (!found && (hasCitation(tree) || /(?:^|\n)nocite\s*:/.test(yaml)))
      void this.prepareYaml(yaml);
    return found?.resources;
  }
  revision(source: string): number {
    return this.cache.get(this.key(citationYaml(source)))?.revision ?? 0;
  }
  wait(source: string): Promise<unknown> | undefined {
    if (!source.includes('@') && !/(?:^|\n)nocite\s*:/.test(source)) return;
    if (this.cache.get(this.key(citationYaml(source)))?.settled) return;
    return this.prepare(source);
  }
  async prepare(source: string) {
    if (!source.includes('@') && !/(?:^|\n)nocite\s*:/.test(source)) return;
    return this.prepareYaml(citationYaml(source));
  }
  private keys = new Map<string, string>();
  uses(source: string, key: string) {
    return this.key(citationYaml(source)) === key;
  }
  private key(yaml: string) {
    const defaults = this.settings().citations;
    const cacheKey = JSON.stringify([defaults, yaml]);
    let key = this.keys.get(cacheKey);
    if (key === undefined) {
      const metadata = this.readFrontmatter(yaml) ?? {};
      key = JSON.stringify([
        metadata.bibliography ?? defaults.bibliography,
        metadata.csl ?? defaults.style,
        metadata.lang,
        metadata.nocite,
      ]);
      if (this.keys.size >= 8) this.keys.delete(this.keys.keys().next().value!);
      this.keys.set(cacheKey, key);
    }
    return key;
  }
  private async prepareYaml(yaml: string) {
    if (this.stopped || !this.settings().features.citations) return;
    const key = this.key(yaml),
      found = this.cache.get(key);
    if (found) return found.pending;
    const entry: {
      files: Set<string>;
      revision: number;
      resources?: CitationResources;
      settled?: boolean;
      pending: Promise<CitationResources | undefined>;
    } = { files: new Set(), revision: ++this.serial, pending: Promise.resolve(undefined) };
    if (this.cache.size >= 40) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, entry);
    entry.pending = this.load(yaml, entry.files)
      .then((resources) => {
        if (this.stopped || this.cache.get(key) !== entry) return;
        entry.resources = resources;
        entry.settled = true;
        if (resources) this.changed(key);
        return resources;
      })
      .catch((error) => {
        entry.settled = true;
        this.report(`Citations: ${String(error)}`);
        return undefined;
      });
    return entry.pending;
  }
  private async read(path: string, files: Set<string>) {
    files.add(path);
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw Error(`Local citation file not found: ${path}`);
    return this.app.vault.read(file);
  }
  private async load(yaml: string, files: Set<string>): Promise<CitationResources | undefined> {
    const metadata = this.readFrontmatter(yaml);
    if (!metadata) throw Error('Invalid YAML frontmatter');
    const defaults = this.settings().citations,
      paths = metadata.bibliography ?? defaults.bibliography,
      bibliography = typeof paths === 'string' ? [paths] : Array.isArray(paths) ? paths : [];
    if (!bibliography.length) return;
    if (bibliography.some((path) => typeof path !== 'string'))
      throw Error('Bibliography paths must be text');
    const selection = typeof metadata.csl === 'string' ? metadata.csl : defaults.style,
      style = ['apa', 'ieee', 'chicago'].includes(selection)
        ? selection
        : await this.read(selection, files),
      texts = await Promise.all(
        [...new Set<string>(bibliography)].map((path) => this.read(path, files)),
      ),
      engine = await import('./engine');
    if (this.stopped) return;
    this.formatter = engine.formatCitations;
    const items = texts.flatMap((text) => engine.readBibliography(text)),
      ids = new Set<string>();
    for (const item of items) {
      const id = String(item.id);
      if (ids.has(id)) throw Error(`Duplicate bibliography identifier: ${id}`);
      ids.add(id);
    }
    let locale: string | undefined;
    if (typeof metadata.lang === 'string')
      try {
        locale = new Intl.Locale(metadata.lang).baseName;
      } catch {
        /* Native language diagnostics own malformed tags. */
      }
    const labels =
        (terms as Record<string, Record<string, string>>)[locale ?? 'en-US'] ??
        Object.entries(terms).find(([id]) => id.split('-')[0] === locale?.split('-')[0])?.[1] ??
        terms['en-US'],
      nocite = metadata.nocite,
      uncited = (
        typeof nocite === 'string' ? nocite.split(/[;,]\s*/) : Array.isArray(nocite) ? nocite : []
      )
        .filter((value: unknown): value is string => typeof value === 'string')
        .map((id: string) => id.trim().replace(/^@/, '')),
      options = { style, locale, uncited },
      noteStyle = engine.formatCitations([], [], { style, locale }).noteStyle;
    return {
      ...options,
      items,
      noteStyle,
      identifiers: [...ids],
      includeUncited: uncited.length > 0,
      terms: labels,
    };
  }
  format(document: DocumentModel): CitationResult | undefined {
    if (!this.settings().features.citations) return;
    const known = this.formatted.get(document);
    if (known) return known;
    const key = this.key(citationYaml(document.source));
    const resources = this.cache.get(key)?.resources;
    if (!resources || !this.formatter) return;
    try {
      const requests = documentCitations(document, resources.noteStyle),
        signature = JSON.stringify([key, requests]);
      let result = this.indexes.get(signature);
      if (!result) {
        result = this.formatter(requests, resources.items, resources);
        if (this.indexes.size >= 20) this.indexes.delete(this.indexes.keys().next().value!);
        this.indexes.set(signature, result);
      }
      this.formatted.set(document, result);
      for (const id of result.missing) this.report(`Unknown citation: ${id}`);
      return result;
    } catch (error) {
      this.report(`Citation formatting: ${String(error)}`);
    }
  }
  invalidate(path?: string): readonly string[] {
    const affected: string[] = [];
    for (const [key, entry] of this.cache)
      if (!path || entry.files.has(path)) {
        this.cache.delete(key);
        affected.push(key);
      }
    if (affected.length) {
      this.formatted = new WeakMap();
      for (const signature of this.indexes.keys())
        if (affected.includes(JSON.parse(signature)[0])) this.indexes.delete(signature);
    }
    return affected;
  }
  dispose() {
    this.stopped = true;
    this.cache.clear();
    this.keys.clear();
    this.indexes.clear();
    this.formatted = new WeakMap();
    this.formatter = undefined;
  }
}
