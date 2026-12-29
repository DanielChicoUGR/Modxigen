/** The symbol index in the browser: fetched once, the first time something needs it. */
import { href } from '../../lib/url';
import type { SymbolIndex } from './format';
import type { SymbolInfo } from './match';

export interface Loaded { symbols: SymbolInfo[]; kindNames: Map<string, string> }

let loading: Promise<Loaded> | undefined;

async function fetchIndex(): Promise<Loaded> {
  const response = await fetch(href('/symbols.json'));
  if (!response.ok) throw new Error(`symbols.json: ${response.status}`);
  const { kinds, scopes, pages, entries } = (await response.json()) as SymbolIndex;
  const symbols = entries.map(([kind, name, scope, page, anchor, brief]): SymbolInfo => ({
    kind: kinds[kind]![0], name, scope: scopes[scope]!, brief,
    url: href(pages[page]!) + (anchor && `#${anchor}`),
  }));
  return { symbols, kindNames: new Map(kinds) };
}

export function loadSymbols(): Promise<Loaded> {
  // After a failure the next call tries again.
  return (loading ??= fetchIndex().catch((error: unknown) => { loading = undefined; throw error; }));
}
