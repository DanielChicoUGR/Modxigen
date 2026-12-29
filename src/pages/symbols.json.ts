/** Every name of the project, for the search box and the previews in the source code. */
import type { APIRoute } from 'astro';
import type { Entry, SymbolIndex } from '../components/search/format';
import type { Doc, Id } from '../model/types';
import { kindName, type AnyKind } from '../lib/i18n';
import { plainText } from '../components/rich/html';
import { compounds, site } from '../lib/site';

const BRIEF = 140;

function numbered<T>(): { list: T[]; of: (value: T) => number } {
  const list: T[] = [];
  const seen = new Map<T, number>();
  return {
    list,
    of(value) {
      let at = seen.get(value);
      if (at === undefined) seen.set(value, (at = list.push(value) - 1));
      return at;
    },
  };
}

function briefOf(doc: Doc): string {
  const text = plainText(doc.brief).replace(/\s+/g, ' ').trim();
  return text.length <= BRIEF ? text : `${text.slice(0, text.lastIndexOf(' ', BRIEF))}…`;
}

export const GET: APIRoute = () => {
  const kinds = numbered<AnyKind>();
  const scopes = numbered<string>();
  const pages = numbered<string>();
  const entries: Entry[] = [];
  const done = new Set<Id>();

  function add(id: Id, kind: AnyKind, name: string, scope: string, doc: Doc) {
    const url = site.urls[id];
    if (!url || !name || done.has(id)) return;
    done.add(id);
    const [page = '', anchor = ''] = url.split('#');
    entries.push([kinds.of(kind), name, scopes.of(scope), pages.of(page), anchor, briefOf(doc)]);
  }
  /** What is left of a qualified name, or of a path, without its last part. */
  const scopeOf = (whole: string, name: string, separator: string) =>
    whole.endsWith(separator + name) ? whole.slice(0, -(separator + name).length) : '';

  for (const c of compounds) {
    if (c.id !== site.home) add(c.id, c.kind, c.title, scopeOf(c.name, c.title, c.kind === 'file' || c.kind === 'dir' ? '/' : '::'), c.doc);
    for (const member of c.sections.flatMap((section) => section.members)) {
      if (member.owner !== c.id) continue;
      const scope = scopeOf(member.qualified, member.name, '::');
      const className = scope.split('::').at(-1)?.replace(/<.*/, '');
      const kind = member.kind !== 'function' ? member.kind : member.name === className ? 'constructor' : member.name === `~${className}` ? 'destructor' : 'function';
      add(member.id, kind, member.name, scope, member.doc);
      for (const value of member.enumValues) add(value.id, 'enumValue', value.name, member.name ? member.qualified : scope, value.doc);
    }
  }
  const index: SymbolIndex = { kinds: kinds.list.map((kind) => [kind, kindName(kind)]), scopes: scopes.list, pages: pages.list, entries };
  return new Response(JSON.stringify(index), { headers: { 'Content-Type': 'application/json' } });
};
