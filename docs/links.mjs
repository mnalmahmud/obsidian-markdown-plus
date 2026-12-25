import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Check that every link and picture of the built site leads somewhere. */
const dist = join(import.meta.dirname, 'dist');
const origin = 'https://site.test';
const files = readdirSync(dist, { recursive: true }).map((name) => name.replaceAll('\\', '/'));
const pages = new Map(
  files
    .filter((name) => name.endsWith('.html'))
    .map((name) => [name, readFileSync(join(dist, name), 'utf8')]),
);
const base = /<a href="([^"]*)"[^>]*class="[^"]*site-title/.exec(pages.get('index.html'))?.[1];
if (!base) throw Error('The home page has no title link');
const has = (html, id) => html.includes(` id="${id}"`) || html.includes(` id=${id}`);
const broken = [];
let count = 0;
for (const [page, html] of pages) {
  const from = new URL(page.replace(/index\.html$/, ''), origin + base);
  for (const [, link] of html.matchAll(/ (?:href|src)="([^"]+)"/g)) {
    const url = new URL(link.replaceAll('&#38;', '&').replaceAll('&amp;', '&'), from);
    if (url.origin !== origin) continue;
    count++;
    let path = relative(base, decodeURIComponent(url.pathname));
    if (!path || url.pathname.endsWith('/')) path = join(path, 'index.html');
    const id = decodeURIComponent(url.hash.slice(1));
    if (!files.includes(path) || (id && pages.has(path) && !has(pages.get(path), id)))
      broken.push(`${page}: ${link}`);
  }
}
if (broken.length) throw Error(`Broken links:\n${[...new Set(broken)].join('\n')}`);
console.log(`${count} links on ${pages.size} pages work.`);
