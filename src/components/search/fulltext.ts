/** Full text results from Pagefind, whose script is only fetched with the first search. */
import { href } from '../../lib/url';

export interface TextHit { url: string; title: string; section?: string; excerpt: string }

interface Section { title: string; url: string; excerpt: string; locations: number[] }
interface PageData { url: string; excerpt: string; meta: Record<string, string>; sub_results: Section[] }
interface Pagefind {
  options(options: { baseUrl: string; excerptLength: number }): Promise<void>;
  /** Null when a later call has replaced this one. */
  debouncedSearch(query: string, options: object, wait: number): Promise<{ results: { data(): Promise<PageData> }[] } | null>;
}

let engine: Promise<Pagefind> | undefined;

async function start(): Promise<Pagefind> {
  // Pagefind writes this file after the build, so the bundler must not look for it.
  const pagefind = (await import(/* @vite-ignore */ href('/pagefind/pagefind.js'))) as Pagefind;
  await pagefind.options({ baseUrl: href('/'), excerptLength: 22 });
  return pagefind;
}

function toHit({ url, excerpt, meta, sub_results }: PageData): TextHit {
  // The section with most matches is a better place to land than the top of a long page.
  const best = sub_results.reduce<Section | undefined>((a, b) => (a && a.locations.length >= b.locations.length ? a : b), undefined);
  const title = meta.title ?? url;
  if (!best || best.url === url) return { url, title, excerpt };
  return { url: best.url, title, section: best.title === title ? undefined : best.title, excerpt: best.excerpt };
}

/** Nothing when another search has started in the meantime. */
export async function searchText(query: string, limit: number): Promise<TextHit[] | undefined> {
  engine ??= start().catch((error: unknown) => { engine = undefined; throw error; });
  const found = await (await engine).debouncedSearch(query, {}, 180);
  if (!found) return undefined;
  return (await Promise.all(found.results.slice(0, limit).map((result) => result.data()))).map(toHit);
}
