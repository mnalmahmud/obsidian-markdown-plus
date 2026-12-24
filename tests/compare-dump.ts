import { readFileSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { analyze, nativeHtml, nativeCitations } from './native-source';
import { NumberingRegistry } from '../src/core/registry';
import { RenderBinding } from '../src/document/binding';
import { presentReading } from '../src/app/reading';

/** Everything a reader or an editor view could observe, in a form that two builds can compare. */
const [input, output] = process.argv.slice(2);
const plain = (_key: string, value: unknown) =>
  value instanceof Map ? ['Map', ...value] : value instanceof Set ? ['Set', ...value] : value;
const results = (JSON.parse(readFileSync(input, 'utf8')) as string[]).map((source) => {
  try {
    const registry = new NumberingRegistry();
    const html = nativeHtml(source);
    const model = analyze(source, registry);
    const dom = new JSDOM('<article>' + html + '</article>');
    const root = dom.window.document.querySelector('article')!;
    root.querySelectorAll('.math').forEach((math) => math.classList.add('is-loaded'));
    presentReading(root, new RenderBinding(model), registry);
    root.querySelectorAll('.math').forEach((math) => math.classList.remove('is-loaded'));
    const reading = root.innerHTML;
    dom.window.close();
    const cited = nativeCitations(source, {
      noteStyle: true,
      identifiers: ['smith2024', 'doe2025'],
      terms: {},
    }).html;
    return { html, reading, cited, model: JSON.parse(JSON.stringify(model, plain)) };
  } catch (error) {
    return { error: String(error) };
  }
});
writeFileSync(output, JSON.stringify(results));
