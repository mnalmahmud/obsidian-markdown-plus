import { generatedLinks, type ViewNavigation } from './navigation';
import { presentGlossary } from '../features/glossary/reading';
import { presentLayouts } from '../features/containers/reading';
import { presentReferences } from '../features/references/reading';
import { presentCodeLines } from '../features/code/integration';
import type { FootnoteModel, ListConvention } from '../core/types';
import type { NumberingRegistry } from '../core/registry';
import { RenderBinding } from '../document/binding';
import { contentDirection } from './direction';
import { PresentationPatch } from './patch';
import { presentAttributes } from '../features/attributes/reading';
import { listCounterStyle } from '../features/lists/fancy';
import { tableHeaders } from '../features/tables/reading';
import { navigationScope, presentNavigation } from '../features/navigation/reading';

export interface ReadingOptions {
  viewNavigation?: ViewNavigation;
  sourcePath?: string;
  documentId?: string;
  navigate?: (offset: number) => boolean;
  nativeLink?: (offset: number, event: MouseEvent) => boolean;
  sourceOccurrences?: boolean;
  localize?: boolean;
  section?: { lineStart: number; lineEnd: number } | null;
  sectionFor?: (node: HTMLElement) => { lineStart: number; lineEnd: number } | null;
  measureMarker?: (node: HTMLElement, text: string) => number | undefined;
}
const canvases = new WeakMap<Document, CanvasRenderingContext2D>();
function width(element: HTMLElement, text: string): number | undefined {
  const document = element.ownerDocument,
    window = document.defaultView;
  if (!window || !('CanvasRenderingContext2D' in window)) return;
  let canvas = canvases.get(document);
  if (!canvas) {
    canvas = document.createElement('canvas').getContext('2d') ?? undefined;
    if (!canvas) return;
    canvases.set(document, canvas);
  }
  const marker = window.getComputedStyle(element, '::marker'),
    font = window.getComputedStyle(element);
  canvas.font =
    marker.font ||
    font.font ||
    `${font.fontStyle} ${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
  if ('letterSpacing' in canvas) canvas.letterSpacing = marker.letterSpacing || font.letterSpacing;
  return canvas.measureText(text).width;
}
function valueKey(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

/** Apply a fully resolved binding; no document analysis or semantic guessing occurs here. */
export function presentReading(
  root: HTMLElement,
  binding: RenderBinding,
  registry: NumberingRegistry,
  options: ReadingOptions = {},
): PresentationPatch {
  const patch = new PresentationPatch(),
    document = binding.document,
    embed = root.closest('.internal-embed');
  presentAttributes(root, patch);
  tableHeaders(root, patch);
  presentCodeLines(root, patch);
  const scope = navigationScope(root, options.documentId ?? binding.native.key);
  const linkTarget = generatedLinks(root, patch, options.navigate, options.nativeLink);
  presentLayouts(root, patch, scope, options.sourcePath, options.viewNavigation);
  presentGlossary(root, patch, scope, binding, linkTarget);
  presentReferences(root, binding, registry, patch, scope, linkTarget, options.localize !== false);
  presentNavigation(root, binding, registry, patch, scope, linkTarget, options.localize !== false);
  const exampleId = (name: string) =>
    'extended-markdown-example-' + encodeURIComponent(scope) + '-' + encodeURIComponent(name);
  for (const item of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-example-label][id]',
  )) {
    const name = item.dataset.extendedMarkdownExampleLabel!;
    if (
      item.closest('.internal-embed') === embed &&
      item.dataset.extendedMarkdownKey &&
      item.id === 'extended-markdown-example-' + encodeURIComponent(name)
    )
      patch.attribute(item, 'id', exampleId(name));
  }
  for (const reference of root.querySelectorAll<HTMLElement>(
    '[data-extended-markdown-example-reference]',
  )) {
    if (
      reference.closest('.internal-embed') !== embed ||
      reference.dataset.extendedMarkdownDocument !== binding.native.key
    )
      continue;
    const name = reference.dataset.extendedMarkdownExampleReference!,
      example = document.examples.get(name);
    if (!example) continue;
    const text = reference.firstChild;
    if (text?.nodeType === 3)
      patch.text(
        text as Text,
        `(${registry.format(example.ordinal, options.localize === false ? 'latn' : example.context.system).text})`,
      );
    linkTarget(reference, exampleId(name), example.target);
  }
  if (options.localize === false && !options.sourceOccurrences) return patch;
  const nodes = (selector: string): HTMLElement[] =>
    [
      ...(root.matches(selector) ? [root] : []),
      ...root.querySelectorAll<HTMLElement>(selector),
    ].filter((node) => node.closest('.internal-embed') === embed);
  const key = (node: HTMLElement) => {
    const ancestor = node.closest<HTMLElement>('[data-extended-markdown-document]');
    if (ancestor?.closest('.internal-embed') === embed)
      return ancestor?.dataset.extendedMarkdownDocument;
    return [...node.querySelectorAll<HTMLElement>('[data-extended-markdown-document]')].find(
      (child) => child.closest('.internal-embed') === embed,
    )?.dataset.extendedMarkdownDocument;
  };
  const rules = new Map<string, string>(),
    gutters = new Map<HTMLElement, number>();
  const counter = (ordinal: number, system: string, convention?: ListConvention) => {
    const formatted = registry.format(ordinal, system);
    const prefix = convention?.prefix ?? formatted.prefix,
      suffix = convention?.suffix ?? formatted.suffix;
    const numeric =
      formatted.tier === 'intl' || formatted.tier === 'unicode'
        ? registry.systems.get(formatted.system)
        : undefined;
    if (numeric?.digits === '0123456789' && prefix === '' && suffix === '. ')
      return { name: 'decimal', text: formatted.text + suffix, numeric: true };
    const name = numeric?.digits
      ? `extended-markdown-n-${formatted.system}-${valueKey(prefix + suffix)}`
      : `extended-markdown-v-${valueKey(JSON.stringify([system, ordinal, prefix, formatted.text, suffix]))}`;
    if (!rules.has(name))
      rules.set(
        name,
        numeric?.digits
          ? `@counter-style ${name} {system:numeric;symbols:${[...numeric.digits].map(cssString).join(' ')};prefix:${cssString(prefix)};suffix:${cssString(suffix)};fallback:decimal;}`
          : `@counter-style ${name} {system:fixed ${ordinal};symbols:${cssString(formatted.text)};prefix:${cssString(prefix)};suffix:${cssString(suffix)};fallback:decimal;}`,
      );
    return { name, text: prefix + formatted.text + suffix, numeric: !!numeric?.digits };
  };
  const measure = (element: HTMLElement, text: string) => {
    const list = element.parentElement;
    if (list?.tagName === 'OL') {
      const measured = (options.measureMarker ?? width)(element, text);
      if (measured !== undefined && Number.isFinite(measured))
        gutters.set(list, Math.max(gutters.get(list) ?? 0, measured));
    }
  };
  const marker = (element: HTMLElement, system: string, name: string) => {
    patch.style(element, 'list-style-type', name);
    patch.attribute(element, 'data-extended-markdown-system', system);
  };
  const localize = (link: HTMLElement, footnote: FootnoteModel, native: number) => {
    const walker = root.ownerDocument.createTreeWalker(link, 4);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node as Text,
        match = /^(\s*\[?)(\d+)(?:([:-])(\d+))?(?=[:\]\s-]|$)/.exec(text.data);
      if (!match || Number(match[2]) !== native) continue;
      const bound = options.sourceOccurrences && binding.reference(native, Number(match[4] ?? 0));
      const occurrence = bound ? bound.reference.occurrence : Number(match[4] ?? 0),
        system = options.localize === false ? 'latn' : footnote.context.system;
      if (bound) {
        patch.attribute(link, 'data-extended-markdown-footnote', footnote.id);
        patch.attribute(link, 'data-extended-markdown-occurrence', String(occurrence));
      }
      patch.text(
        text,
        match[1] +
          registry.formatReference(footnote.ordinal, occurrence, system, 'latn', match[3]) +
          text.data.slice(match[0].length),
      );
      patch.style(link, 'unicode-bidi', 'isolate');
      patch.attribute(link, 'data-extended-markdown-system', system);
      break;
    }
  };
  for (const link of nodes(
    'a.footnote-link:not(.footnote-backref),.footnote-ref a,a[data-footnote-id^="fnref-"]',
  )) {
    const match = /#fn-(\d+)(?:-|$)/.exec(link.getAttribute('href') ?? '');
    if (!match) continue;
    const ordinal = Number(match[1]),
      footnote = binding.footnote(ordinal, link.getAttribute('data-footref'), key(link));
    if (footnote) localize(link, footnote, ordinal);
  }
  if (options.localize === false) return patch;
  for (const list of nodes('ol')) {
    if (
      list.matches('.footnotes>ol,.footnote-list') ||
      list.querySelector(':scope>li[data-footnote-id^="fn-"],:scope>li.footnote-item')
    )
      continue;
    const items = [...list.children].filter((node): node is HTMLLIElement => node.tagName === 'LI');
    if (
      !items.length ||
      (!list.dataset.extendedMarkdownKey &&
        !list.dataset.extendedMarkdownList &&
        !items.some((item) => item.dataset.extendedMarkdownKey))
    )
      continue;
    let info = options.sectionFor?.(list) ?? options.section;
    const definition = list.closest<HTMLElement>('li[data-footnote-id^="fn-"]');
    if (definition) {
      const ordinal = Number(/^fn-(\d+)(?:-|$)/.exec(definition.dataset.footnoteId ?? '')?.[1]);
      const footnote = binding.footnote(ordinal, undefined, key(definition));
      const source = footnote && document.indexes.definitions.get(footnote.id);
      if (source)
        info = {
          lineStart: document.lineOffsets.findLastIndex((value) => value <= source.from),
          lineEnd: document.lineOffsets.findLastIndex((value) => value < source.to),
        };
    }
    const resolved = binding.list(
      {
        document: list.dataset.extendedMarkdownDocument,
        key: list.dataset.extendedMarkdownKey,
        index:
          list.dataset.extendedMarkdownList === undefined
            ? undefined
            : Number(list.dataset.extendedMarkdownList),
        items: items.map((item) => ({
          key: item.dataset.extendedMarkdownKey,
          index:
            item.dataset.extendedMarkdownItem === undefined
              ? undefined
              : Number(item.dataset.extendedMarkdownItem),
        })),
      },
      info
        ? {
            from: document.lineOffsets[info.lineStart] ?? 0,
            to: document.lineOffsets[info.lineEnd + 1] ?? document.source.length,
          }
        : undefined,
    );
    if (!resolved) continue;
    const style = list.ownerDocument.defaultView?.getComputedStyle(list).listStyleType;
    const ownDecimal =
      resolved.list.numbering?.style === 'decimal' &&
      style === listCounterStyle(resolved.list.numbering);
    const { context, numbering } = resolved.list;
    const preserve =
      !context.forced &&
      !ownDecimal &&
      !!style &&
      !['decimal', 'initial'].includes(style) &&
      !/^extended-markdown-(?:n|v)-/.test(style);
    if (!preserve) patch.attribute(list, 'data-extended-markdown-system', context.system);
    const direction = context.dir;
    if (direction) {
      const explicit = contentDirection(list, root),
        effective = explicit ?? direction;
      if (!explicit) patch.attribute(list, 'dir', effective);
      for (const item of items)
        if (!['rtl', 'ltr'].includes(item.dir)) patch.attribute(item, 'dir', effective);
    }
    let next = (list as HTMLOListElement).start;
    items.forEach((item, index) => {
      const native = item.hasAttribute('value') ? item.value : next;
      next = native + 1;
      const ordinal = resolved.items[index].ordinal;
      if (native !== ordinal) patch.attribute(item, 'value', String(ordinal));
    });
    if (!preserve) {
      const counters = resolved.items.map(({ ordinal }) =>
        counter(ordinal, context.system, numbering),
      );
      const first = counters[0];
      const window = list.ownerDocument.defaultView;
      const useListCounter = first?.numeric && counters.every(({ name }) => name === first.name);
      if (useListCounter && first.name !== style) patch.style(list, 'list-style-type', first.name);
      items.forEach((item, index) => {
        const { name, text } = counters[index];
        const itemStyle =
          useListCounter && context.forced && window?.getComputedStyle(item).listStyleType;
        if (!useListCounter || (itemStyle && itemStyle !== name))
          marker(item, context.system, name);
        measure(item, text);
      });
    }
  }
  const definitions = nodes(
    '.footnotes>ol>li,.footnote-list>li,li.footnote-item,li[data-footnote-id^="fn-"]',
  );
  for (const list of nodes('nav.extended-markdown-toc ol')) {
    const style = list.ownerDocument.defaultView?.getComputedStyle(list).listStyleType;
    [...list.children].forEach((item, index) => {
      if (item.tagName !== 'LI') return;
      const link = item.querySelector<HTMLElement>('a[data-extended-markdown-heading-link]');
      const heading = link && binding.heading(Number(link.dataset.extendedMarkdownHeadingLink));
      if (!heading || (!heading.context.forced && style && style !== 'decimal')) return;
      const { name, text } = counter(index + 1, heading.context.system);
      marker(item as HTMLElement, heading.context.system, name);
      measure(item as HTMLElement, text);
    });
  }
  definitions.forEach((item, index) => {
    const ordinal = Number(
      /^fn-(\d+)(?:-|$)/.exec(item.getAttribute('data-footnote-id') ?? '')?.[1] ??
        item.getAttribute('value') ??
        index + 1,
    );
    const footnote = binding.footnote(ordinal, undefined, key(item));
    if (!footnote) return;
    if (ordinal !== footnote.ordinal) patch.attribute(item, 'value', String(footnote.ordinal));
    const { name, text } = counter(footnote.ordinal, footnote.context.system);
    marker(item, footnote.context.system, name);
    measure(item, text);
  });
  for (const [list, measured] of gutters) {
    const computed = list.ownerDocument.defaultView?.getComputedStyle(list);
    if (computed?.listStylePosition === 'inside') continue;
    const current = Number.parseFloat(computed?.paddingInlineStart ?? '0') || 0;
    if (measured > current) patch.style(list, 'padding-inline-start', `${Math.ceil(measured)}px`);
  }
  if (rules.size) {
    const style = root.ownerDocument.createElement('style');
    style.dataset.extendedMarkdownStyles = '';
    style.textContent = [...rules.values()].join('\n');
    root.append(style);
    patch.inserted(style);
  }
  return patch;
}

function cssString(text: string): string {
  return (
    '"' +
    [...text]
      .map((char) => (/["\\\n\r\f]/.test(char) ? `\\${char.codePointAt(0)!.toString(16)} ` : char))
      .join('') +
    '"'
  );
}
