/**
 * The symbol index as it travels to the browser: arrays instead of objects, and repeated strings stored once.
 * `src/pages/symbols.json.ts` writes it, `load.ts` reads it.
 */
import type { AnyKind } from '../../lib/i18n';

/** kind, name, scope and page are positions: name is the text itself; scope and page point into the lists below. */
export type Entry = [kind: number, name: string, scope: number, page: number, anchor: string, brief: string];

export interface SymbolIndex {
  /** Each kind with its name in the language of the site, so that the browser needs no translations. */
  kinds: [AnyKind, string][];
  /** What goes before the name: "cache::Store" for a member, "src/net" for a file. */
  scopes: string[];
  /** Root-relative URLs, without the deployment base. */
  pages: string[];
  entries: Entry[];
}
