import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { gzipSync, strToU8 } from 'fflate';
import { JSDOM } from 'jsdom';

/**
 * Generate the runtime tables in src/generated from pinned Unicode, CLDR and CSL data.
 * Downloads are kept in node_modules/.cache/markdown-plus, so later builds work offline.
 */
const root = join(import.meta.dirname, '..');
const cache = join(root, 'node_modules/.cache/markdown-plus');
const generated = join(root, 'src/generated');
const cldrVersion = '49';
const unicodeVersion = '18.0.0';
const emojiVersion = '4.1.0';
const citations = JSON.parse(readFileSync(join(import.meta.dirname, 'citations.json'), 'utf8'));

/** The path in the cache holds the version, so a new version is downloaded again. */
async function pinned(path, url) {
  const file = join(cache, path);
  if (!existsSync(file)) {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw Error(`${response.status} ${response.statusText}: ${url}`);
    const text = await response.text();
    if (file.endsWith('.csl') || file.endsWith('.xml')) xml(text);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return readFileSync(file, 'utf8');
}
const { DOMParser } = new JSDOM().window;
function xml(text) {
  const document = new DOMParser().parseFromString(text, 'text/xml');
  if (document.querySelector('parsererror')) throw Error('Invalid XML in the downloaded data');
  return document;
}
const cldr = (path) =>
  pinned(
    `cldr-${cldrVersion}/${path}`,
    `https://raw.githubusercontent.com/unicode-org/cldr/release-${cldrVersion}/common/${path}`,
  );
const unicode = (name) =>
  pinned(
    `unicode-${unicodeVersion}/${name}`,
    `https://www.unicode.org/Public/${unicodeVersion}/ucd/${name}`,
  );
const csl = (repository, commit, name) =>
  pinned(
    `citations/${commit}-${name}`,
    `https://raw.githubusercontent.com/citation-style-language/${repository}/${commit}/${name}`,
  );
const write = (name, value) => writeFileSync(join(generated, name), JSON.stringify(value) + '\n');
/** The fields of each line in a Unicode data file, without its comments. */
const fields = (text) =>
  text.split(/\r?\n/).map((line) =>
    line
      .split('#')[0]
      .split(';')
      .map((field) => field.trim()),
  );

mkdirSync(generated, { recursive: true });
const rbnfLocales = ['root', 'zh', 'zh_Hant', 'ja'];
const styles = {
  apa: 'apa.csl',
  ieee: 'ieee.csl',
  chicago: 'chicago-notes-bibliography.csl',
};
const [
  emojiText,
  systemsXml,
  likelyXml,
  metadataText,
  scriptsText,
  aliasesText,
  rbnfXml,
  styleXml,
  localeXml,
] = await Promise.all([
  pinned(
    `gemoji-${emojiVersion}.json`,
    `https://raw.githubusercontent.com/github/gemoji/v${emojiVersion}/db/emoji.json`,
  ),
  cldr('supplemental/numberingSystems.xml'),
  cldr('supplemental/likelySubtags.xml'),
  cldr('properties/scriptMetadata.txt'),
  unicode('Scripts.txt'),
  unicode('PropertyValueAliases.txt'),
  Promise.all(rbnfLocales.map((locale) => cldr(`rbnf/${locale}.xml`))),
  Promise.all(Object.values(styles).map((name) => csl('styles', citations.stylesCommit, name))),
  Promise.all(citations.locales.map((name) => csl('locales', citations.localesCommit, name))),
]);

write(
  'emoji.json',
  Object.fromEntries(
    JSON.parse(emojiText).flatMap(({ emoji, aliases }) => aliases.map((name) => [name, emoji])),
  ),
);

const numbers = join(
  dirname(createRequire(import.meta.url).resolve('cldr-numbers-full/package.json')),
  'main',
);
const preferences = Object.fromEntries(
  readdirSync(numbers)
    .sort()
    .map((locale) => {
      const { defaultNumberingSystem, otherNumberingSystems } = JSON.parse(
        readFileSync(join(numbers, locale, 'numbers.json'), 'utf8'),
      ).main[locale].numbers;
      return [locale, { default: defaultNumberingSystem, ...otherNumberingSystems }];
    }),
);
write('locales.json', preferences);

const systems = Object.fromEntries(
  [...xml(systemsXml).querySelectorAll('numberingSystem')].map((node) => {
    const { id, ...rest } = Object.fromEntries([...node.attributes].map((a) => [a.name, a.value]));
    if (rest.type === 'numeric' && [...rest.digits].length !== 10)
      throw Error(`The numbering system ${id} needs ten digits`);
    return [id, rest];
  }),
);
write('numbering.json', systems);

// The rule text is normative. The XML rules beside it are deprecated.
write(
  'rbnf.json',
  Object.fromEntries(
    rbnfLocales.map((locale, index) => [
      locale,
      Object.fromEntries(
        [...xml(rbnfXml[index]).querySelectorAll('rulesetGrouping')].map((group) => [
          group.getAttribute('type'),
          group.querySelector('rbnfRules')?.textContent.trim() ?? '',
        ]),
      ),
    ]),
  ),
);

const aliases = new Map(
  fields(aliasesText)
    .filter(([property, , name]) => property === 'sc' && name)
    .map(([, short, name]) => [name, short]),
);
const ranges = fields(scriptsText)
  .filter((line) => line.length === 2)
  .map(([span, script]) => {
    const [first, last = first] = span.split('..').map((point) => parseInt(point, 16));
    return [first, last, aliases.get(script)];
  })
  .sort((a, b) => a[0] - b[0]);
write('scripts.json', ranges);
write(
  'script-metadata.json',
  Object.fromEntries(
    fields(metadataText)
      .filter((line) => line.length > 6)
      .map((line) => [line[0], { rtl: line[6] === 'YES' }]),
  ),
);

// Find the numbering systems that prose in each script can mean. Finding them at start-up took
// most of the time that the plugin needs to load.
const scriptOf = (digit) => {
  const point = digit.codePointAt(0);
  return ranges.find(([first, last]) => point >= first && point <= last)?.[2] ?? 'Zyyy';
};
const native = {},
  common = {};
for (const node of xml(likelyXml).querySelectorAll('likelySubtag')) {
  const [locale, maximized] = ['from', 'to'].map((name) =>
    node.getAttribute(name).replaceAll('_', '-'),
  );
  const [language, script] = maximized.split('-');
  const known =
    preferences[locale] ??
    preferences[`${language}-${script}`] ??
    preferences[locale.split('-')[0]];
  const system = known?.native ?? known?.default;
  if (locale.startsWith('und') || !systems[system]?.digits) continue;
  const digits = new Set([...systems[system].digits].map(scriptOf));
  // A locale's digits from an unrelated script do not establish a convention
  // for transliterated prose. Common-script decimal digits remain applicable.
  if ([...digits].every((name) => ['Zyyy', 'Zinh'].includes(name)))
    (common[script] ??= new Set()).add(system);
  // Generic Latin fallbacks in a minority locale are not evidence that prose in
  // another script uses Latin digits. Competing native digit sets (Arab, for
  // example) remain ambiguous and require language metadata.
  if (digits.has(script) || (script === 'Latn' && system === 'latn'))
    (native[script] ??= new Set()).add(system);
}
write(
  'script-systems.json',
  Object.fromEntries(
    Object.entries({ ...common, ...native })
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([script, ids]) => [script, [...ids].sort()]),
  ),
);

const locales = Object.fromEntries(
  citations.locales.map((name, index) => [name.replace(/^locales-|\.xml$/g, ''), localeXml[index]]),
);
const packed = gzipSync(
  strToU8(
    JSON.stringify({
      styles: Object.fromEntries(Object.keys(styles).map((id, index) => [id, styleXml[index]])),
      locales,
    }),
  ),
  // Node's own gzip depends on the computer. Every build must give the same bytes.
  { level: 9, mtime: 0 },
);
write('citations-compressed.json', Buffer.from(packed).toString('base64'));

// Locator labels come from the CSL locale data, including translated short/plural forms.
const locators = new Set(
  'book chapter column figure folio issue line note opus page paragraph part section sub-verbo verse volume number'.split(
    ' ',
  ),
);
write(
  'citation-terms.json',
  Object.fromEntries(
    Object.entries(locales).map(([language, text]) => [
      language,
      Object.fromEntries(
        [...xml(text).getElementsByTagName('term')]
          .filter((term) => locators.has(term.getAttribute('name')))
          .flatMap((term) =>
            [term, ...term.children]
              .map((node) => node.firstChild?.nodeValue?.trim())
              .filter(Boolean)
              .map((label) => [label, term.getAttribute('name')]),
          ),
      ),
    ]),
  ),
);
console.log(
  `CLDR ${cldrVersion}: ${Object.keys(systems).length} systems; Unicode ${unicodeVersion}: ${ranges.length} script ranges; CSL: ${Object.keys(styles).length} styles, ${citations.locales.length} locales`,
);
