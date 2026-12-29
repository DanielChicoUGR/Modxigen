/**
 * Checks a finished site without a browser: `bun run check:site <folder> [--base /docs/]`.
 *
 * Every internal address leads to a file and, with a fragment, to an element of it. Pages have a language, one title and
 * no repeated ids, links have a name, and nothing is loaded from another host.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { SymbolIndex } from '../../src/components/search/format.ts';

interface Use { url: string; from: string; /** The browser fetches it by itself, without a click. */ loaded: boolean }
interface Page { ids: Set<string>; fragments: Set<string> }

const MOST_SHOWN = 15;
const { values, positionals } = parseArgs({ allowPositionals: true, options: { base: { type: 'string', default: '/' } } });
const [root] = positionals;
if (!root || !existsSync(root)) {
  console.error('Usage: bun run check:site <folder> [--base /docs/]');
  process.exit(2);
}
const trimmed = values.base.replace(/^\/+|\/+$/g, '');
const base = trimmed ? `/${trimmed}/` : '/';

const problems = new Map<string, string[]>();
const report = (kind: string, what: string) => { problems.set(kind, [...(problems.get(kind) ?? []), what]); };

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decoded = (text: string): string =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, decimal?: string, hex?: string, name?: string) =>
    decimal || hex ? String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex!, 16)) : (entities[name!] ?? whole));

const files = (readdirSync(root, { recursive: true }) as string[]).filter((file) => statSync(join(root, file)).isFile());
const pages = new Map<string, Page>();
const uses: Use[] = [];

/** Addresses in a style sheet or a style attribute. */
function readCss(css: string, from: string): void {
  for (const [, , url] of css.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) uses.push({ url: url!, from, loaded: true });
  for (const [, url] of css.matchAll(/@import\s+["']([^"']+)/g)) uses.push({ url: url!, from, loaded: true });
}

function readPage(file: string): void {
  const page: Page = { ids: new Set(), fragments: new Set() };
  pages.set(file, page);
  let titles = 0;
  let lang: string | null = null;
  let link: { url: string; name: string } | undefined;
  let css = '';

  new HTMLRewriter()
    .on('*', {
      element(element) {
        const get = (name: string) => decoded(element.getAttribute(name) ?? '');
        const tag = element.tagName;
        const id = get('id');
        if (id) {
          if (page.ids.has(id)) report('Repeated ids', `${file}: ${id}`);
          page.ids.add(id);
          page.fragments.add(id);
        }
        if (tag === 'a' && get('name')) page.fragments.add(get('name'));
        if (tag === 'html') lang = get('lang');
        if (tag === 'h1') titles++;
        if (element.getAttribute('style')) readCss(get('style'), file);

        const loaded = tag !== 'a' && tag !== 'area' && !/^(canonical|alternate|author|license|next|prev)$/.test(get('rel'));
        for (const name of ['href', 'xlink:href', 'src', 'poster', 'data']) {
          const value = element.getAttribute(name);
          if (value === null || (name === 'data' && tag !== 'object')) continue;
          if (value.trim()) uses.push({ url: get(name), from: file, loaded });
          else report('Empty addresses', `${file}: <${tag} ${name}="">`);
        }
        for (const part of get('srcset').split(/,\s+/).filter(Boolean)) uses.push({ url: part.trim().split(/\s/)[0]!, from: file, loaded: true });

        if (link && (get('aria-label') || get('alt'))) link.name += get('aria-label') || get('alt');
        if (tag === 'a' && element.hasAttribute('href')) {
          // Style sheets write `data-n`, the number of a line of code, inside its link.
          const opened = (link = { url: get('href'), name: get('aria-label') || get('title') || get('data-n') });
          element.onEndTag(() => {
            if (!opened.name.trim()) report('Links without a name', `${file}: ${opened.url}`);
            link = undefined;
          });
        }
      },
      text(text) { if (link) link.name += text.text; },
    })
    .on('style', { text(text) { css += text.text; } })
    .transform(readFileSync(join(root!, file), 'utf8'));

  readCss(css, file);
  if (!lang) report('Pages without a language', file);
  if (titles !== 1) report('Pages without exactly one h1', `${file}: ${titles}`);
}

for (const file of files) {
  // Pagefind's own files are not ours, and its paths are relative to a script.
  if (file.startsWith('pagefind/')) continue;
  if (file.endsWith('.html')) readPage(file);
  if (file.endsWith('.css')) readCss(readFileSync(join(root, file), 'utf8'), file);
  if (file.endsWith('.js')) {
    const code = readFileSync(join(root, file), 'utf8');
    for (const [, url] of code.matchAll(/(?:\bfrom|\bimport)\s*\(?["'`](\.{0,2}\/[^"'`]+)/g)) uses.push({ url: url!, from: file, loaded: true });
    // Names of XML vocabularies look like addresses, but nobody loads them.
    for (const [url] of code.matchAll(/https?:\/\/(?!www\.w3\.org\/)[^\s"'`]+/g)) report('Loaded from another host', `${file}: ${url}`);
  }
}

const symbolsFile = join(root, 'symbols.json');
if (existsSync(symbolsFile)) {
  const index = JSON.parse(readFileSync(symbolsFile, 'utf8')) as SymbolIndex;
  for (const [, , , page, anchor] of index.entries) {
    uses.push({ url: `${base.slice(0, -1)}${index.pages[page]}${anchor && `#${encodeURIComponent(anchor)}`}`, from: 'symbols.json', loaded: false });
  }
}

const HOST = 'http://site.invalid';
const existing = new Set(files);
const checked = new Map<string, string | undefined>();

/** What is wrong with a complete address of the site, or nothing. */
function fault(address: string): string | undefined {
  const { pathname, hash } = new URL(address);
  const path = decodeURIComponent(pathname);
  if (!path.startsWith(base)) return 'outside the base';
  const inside = path.slice(base.length);
  const file = inside === '' || inside.endsWith('/') ? `${inside}index.html` : inside;
  if (!existing.has(file)) return 'no such file';
  const fragment = decodeURIComponent(hash.slice(1));
  const page = pages.get(file);
  return fragment && page && !page.fragments.has(fragment) ? 'no such fragment' : undefined;
}

let internal = 0;
for (const { url, from, loaded } of uses) {
  if (/^(data|mailto|blob|tel|ftp|javascript):/i.test(url)) continue;
  if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(url)) {
    if (loaded) report('Loaded from another host', `${from}: ${url}`);
    continue;
  }
  internal++;
  // 404.html is served for any address, so what it uses has to be complete.
  if (from === '404.html' && !/^[/#]/.test(url)) report('Relative addresses in 404.html', url);
  const address = new URL(url, `${HOST}${base}${encodeURI(from).replace(/[?#]/g, encodeURIComponent).replace(/(^|\/)index\.html$/, '$1')}`).href;
  if (!checked.has(address)) checked.set(address, fault(address));
  const wrong = checked.get(address);
  if (wrong) report('Broken addresses', `${from}: ${url} (${wrong})`);
}

console.log(`${root}: ${pages.size} pages, ${internal} internal addresses, ${checked.size} different`);
for (const [kind, found] of problems) {
  console.log(`\n${kind}: ${found.length}`);
  for (const line of found.slice(0, MOST_SHOWN)) console.log(`  ${line}`);
  if (found.length > MOST_SHOWN) console.log(`  … ${found.length - MOST_SHOWN} more`);
}
if (pages.size === 0) console.log('There are no pages.');
process.exit(problems.size > 0 || pages.size === 0 ? 1 : 0);
