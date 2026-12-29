/**
 * First pass: who documents what, and where. Nothing is converted here, so that when the second pass meets a reference,
 * its destination already has a URL no matter which file it is in.
 */
import type { CompoundKind, Id } from '../model/types';
import { Paths, type Options } from './files';
import { memberKind } from './members';
import { anchorName, readableName, separatorOf, splitScopes, withoutMarkup } from './names';
import { memberAnchor, PageIds, slug, UrlTree } from './urls';
import type { Words } from './words';
import { child, children, elements, field, isEl, textOf, type El } from './xml';

/** Compound kinds that have no kind of their own in the model. */
const KIND_ALIASES: Record<string, CompoundKind> = { requirement: 'page', requirements: 'page' };

export interface Entry {
  id: Id;
  el: El;
  kind: CompoundKind;
  /** As Doxygen writes it. */
  raw: string;
  name: string;
  title: string;
  language: string;
  separator: string;
  /** Project path of files and folders, and of the file where anything else is. */
  path?: string;
  url: string;
  ids: PageIds;
}

export interface MemberEntry {
  id: Id;
  el: El;
  owner: Entry;
  url: string;
  anchor: string;
  name: string;
  qualified: string;
  /** Anchors of its enum values, by id. */
  values: Map<Id, string>;
}

/** What a member is searched by when only its id is left: "classtempo_1_1Scheduler_1a2efa…" belongs to "classtempo_1_1Scheduler". */
const ownerInId = (id: Id): Id => id.replace(/_1[a-z]{1,2}[0-9a-f]{32,}$/, '');

export const API = new Set<CompoundKind>([
  'class', 'struct', 'union', 'interface', 'concept', 'enum', 'exception', 'protocol', 'category', 'service', 'singleton',
  'module', 'type', 'namespace',
]);

export class Registry {
  readonly entries = new Map<Id, Entry>();
  readonly members = new Map<Id, MemberEntry>();
  readonly urls: Record<Id, string> = {};
  readonly names: Record<Id, string> = {};
  readonly paths: Paths;
  readonly sourceUrls = new Map<Id, string>();

  private readonly tree = new UrlTree();
  private readonly byPath = new Map<string, Id>();
  /** Headings by their address, also with the name that GitHub gives them. */
  private readonly headings = new Map<string, Id>();
  private readonly elementIds = new Map<El, string>();
  private readonly aliases = new Map<Id, Id>();

  constructor(compounds: El[], projectDir: string, settings: Options, private readonly words: Words) {
    const locations = compounds.map((el) => child(el, 'location')?.attrs.file ?? '');
    this.paths = new Paths(projectDir, locations, settings.list('STRIP_FROM_PATH'));
    for (const el of compounds) if (!isEmptyNamespace(el)) this.addEntry(el, settings.text('PROJECT_NAME'));
    this.addUrls();
    this.addMembers();
    for (const entry of this.entries.values()) this.addAnchors(entry, entry.el);
    for (const member of this.members.values()) this.addAnchors(member.owner, member.el);
  }

  resolve = (refid: string | undefined): Id | undefined => {
    if (!refid) return undefined;
    const id = this.aliases.get(refid) ?? refid;
    return id in this.urls ? id : undefined;
  };

  idOf = (el: El): string | undefined => this.elementIds.get(el);

  /** The file or page at a path, or a heading of it if there is one called like the fragment. */
  file = (path: string, fragment?: string): Id | undefined => {
    const id = this.byPath.get(path.replace(/\/+$/, ''));
    return (id && fragment && this.headings.get(`${this.urls[id]}#${slug(fragment)}`)) || id;
  };

  inRepository = (path: string, link: string): string | undefined => this.paths.inRepository(path, link);

  private addEntry(el: El, projectName: string): void {
    const id = el.attrs.id ?? '';
    const declared = el.attrs.kind ?? 'page';
    const kind = KIND_ALIASES[declared] ?? (declared as CompoundKind);
    const raw = field(el, 'compoundname') ?? id;
    const language = el.attrs.language ?? '';
    const separator = separatorOf(language);
    const file = child(el, 'location')?.attrs.file;
    const written = file && !file.startsWith('[') ? this.paths.shown(file) : undefined;
    const path = kind === 'dir' ? (written ?? this.paths.shown(raw)) : written;
    const title = withoutMarkup(field(el, 'title') ?? '');

    let name = raw;
    let label = title || raw;
    if (kind === 'file' || kind === 'dir') {
      name = path ?? raw;
      label = name.slice(name.lastIndexOf('/') + 1);
    } else if (API.has(kind)) {
      const readable = readableName(raw, separator, this.words.anonymous);
      // Doxygen counts the parameters of a generic class of C# in its name, and does not write them.
      const types = /-\d+-g$/.test(raw) ? children(child(el, 'templateparamlist'), 'param').map((param) => field(param, 'type')) : [];
      const generic = types.length ? `<${types.join(', ')}>` : '';
      name = readable.full + generic;
      label = readable.last + generic;
    } else if (declared === 'requirements') label = this.words.requirements;
    else if (id === 'indexpage' && (!title || title === 'index')) label = projectName;

    this.entries.set(id, { id, el, kind, raw, name, title: label, language, separator, path, url: '', ids: new PageIds() });
    this.names[id] = kind === 'page' || kind === 'group' ? label : name;
    // A page made from a Markdown file is a better destination than the listing of that file.
    if (path && (kind === 'file' || kind === 'dir') && !this.byPath.has(path)) this.byPath.set(path, id);
    if (path && kind === 'page' && isWholeFile(el)) this.byPath.set(path, id);
  }

  private addUrls(): void {
    // Sorted, so that the suffix of a collision does not depend on the order in which Doxygen found things.
    const sorted = Array.from(this.entries.values()).sort((a, b) => compare(a.raw, b.raw) || compare(a.id, b.id));
    for (const entry of sorted) {
      entry.url = this.urlOf(entry);
      this.urls[entry.id] = entry.url;
      if (entry.kind === 'file' && child(entry.el, 'programlisting')) {
        this.sourceUrls.set(entry.id, this.tree.path('/source/', entry.name));
      }
    }
  }

  private urlOf(entry: Entry): string {
    const { id, kind, raw, name, path } = entry;
    if (id === 'indexpage') return '/';
    if (API.has(kind)) return this.tree.scope(raw, kind);
    switch (kind) {
      case 'file': case 'dir': return this.tree.path('/files/', name);
      case 'example': return this.tree.path('/examples/', name);
      case 'group': return this.tree.claim('/groups/', slug(raw), id);
      default: {
        // Without an explicit id, Doxygen names Markdown pages after the escaped path: the file name reads better.
        const parts = raw.startsWith('md_') && path ? path.replace(/\.\w+$/, '').split('/') : [raw];
        const last = parts.pop()!;
        const useFolder = /^(readme|index)$/i.test(last) && parts.length > 0;
        return this.tree.claim('/guide/', slug(useFolder ? parts.pop()! : last), id);
      }
    }
  }

  private addMembers(): void {
    const found = new Map<Id, { el?: El; holders: Entry[] }>();
    for (const entry of this.entries.values()) {
      for (const section of children(entry.el, 'sectiondef')) {
        for (const el of elements(section)) {
          const full = el.name === 'memberdef';
          const id = full ? el.attrs.id : el.name === 'member' ? el.attrs.refid : undefined;
          if (!id) continue;
          let item = found.get(id);
          if (!item) found.set(id, (item = { holders: [] }));
          item.holders.push(entry);
          if (full) item.el ??= el;
        }
      }
    }
    for (const [id, { el, holders }] of found) {
      if (!el) continue;
      const owner = holders.reduce((best, holder) => (rank(id, el, holder) < rank(id, el, best) ? holder : best));
      this.addMember(id, el, owner);
    }
  }

  private addMember(id: Id, el: El, owner: Entry): void {
    const rawName = field(el, 'name') ?? '';
    const name = readableName(rawName.startsWith('operator') ? 'operator' : rawName, owner.separator, this.words.anonymous).last;
    const readable = rawName.startsWith('operator') ? rawName : name;
    const scopeName = field(el, 'qualifiedname')?.slice(0, -rawName.length).replace(/(::|\.)$/, '') ?? (API.has(owner.kind) ? owner.raw : '');
    const scope = scopeName && readableName(`${scopeName}::x`, owner.separator, this.words.anonymous).full.slice(0, -1);
    const qualified = `${scope}${readable}`;

    const anchor = owner.ids.take(memberAnchor(rawName, memberKind(el)));
    const url = `${owner.url}#${anchor}`;
    this.urls[id] = url;
    this.names[id] = qualified;

    const values = new Map<Id, string>();
    for (const value of children(el, 'enumvalue')) {
      const valueId = value.attrs.id ?? '';
      const valueName = field(value, 'name') ?? '';
      const valueAnchor = owner.ids.take(`${anchor}-${valueName}`);
      values.set(valueId, valueAnchor);
      this.urls[valueId] = `${owner.url}#${valueAnchor}`;
      // Values of an enum without "class" live in the scope around it.
      const around = el.attrs.strong === 'no' && owner.separator === '::' ? scope : `${qualified}${owner.separator}`;
      this.names[valueId] = `${around}${valueName}`;
    }
    this.members.set(id, { id, el, owner, url, anchor, name: readable, qualified, values });
  }

  /** Gives an id to every heading and anchor in the descriptions of a compound or a member. */
  private addAnchors(entry: Entry, holder: El): void {
    const top = entry.kind === 'page' && holder === entry.el ? leadingAnchors(holder) : new Set<El>();
    const visit = (el: El): void => {
      const id = el.attrs.id;
      const isHeading = el.name === 'heading' || (/^sect\d$/.test(el.name) && child(el, 'title') !== undefined);
      if (el.name === 'anchor' && id && top.has(el)) this.aliases.set(id, entry.id);
      else if (isHeading || (id && (el.name === 'anchor' || el.name === 'caption' || /^sect\d$/.test(el.name)))) {
        const title = textOf(el.name === 'heading' ? el : child(el, 'title')).trim();
        const given = id ? anchorName(id).replace(/^_+/, '') : '';
        const chosen = entry.ids.take(given && !given.startsWith('autotoc_md') ? slug(given) : slug(title));
        this.elementIds.set(el, chosen);
        // Text copied with \copydoc repeats its anchors: links go to the first one.
        if (id && !(id in this.urls)) {
          this.urls[id] = `${entry.url}#${chosen}`;
          this.names[id] = title || entry.title;
          for (const name of [chosen, slug(title)]) {
            const url = `${entry.url}#${name}`;
            if (!this.headings.has(url)) this.headings.set(url, id);
          }
        }
      }
      for (const kid of el.kids) if (isEl(kid) && kid.name !== 'programlisting') visit(kid);
    };
    const roots = [
      ...DESCRIPTIONS.flatMap((name) => children(holder, name)),
      ...children(holder, 'enumvalue').flatMap((value) => DESCRIPTIONS.flatMap((name) => children(value, name))),
      ...children(child(holder, 'conceptparts'), 'docpart'),
      ...children(holder, 'sectiondef').flatMap((section) => children(section, 'description')),
    ];
    roots.forEach(visit);
  }
}

const DESCRIPTIONS = ['briefdescription', 'detaileddescription', 'inbodydescription'];

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Lower is better. The scope a member is declared in beats the groups and files that also list it. */
function rank(id: Id, el: El, holder: Entry): number {
  const inApi = API.has(holder.kind);
  if (inApi && holder.id === ownerInId(id)) return 0;
  const scope = field(el, 'qualifiedname')?.replace(/\./g, '::') ?? '';
  if (inApi && scope === `${holder.raw}::${field(el, 'name')}`) return 1;
  if (inApi) return holder.kind === 'namespace' ? 3 : 2;
  return holder.kind === 'group' ? 4 : 5;
}

/** Markdown pages start with an anchor for the file and another for the first title. Both mean "the page". */
function leadingAnchors(page: El): Set<El> {
  const found = new Set<El>();
  for (const kid of child(page, 'detaileddescription')?.kids ?? []) {
    if (!isEl(kid)) continue;
    if (kid.name !== 'para') break;
    for (const inner of kid.kids) {
      if (isEl(inner) && inner.name === 'anchor') found.add(inner);
      else if (isEl(inner) || inner.trim()) return found;
    }
  }
  return found;
}

/** Doxygen invents some namespaces, like "std", and gives them nothing to show. */
function isEmptyNamespace(el: El): boolean {
  return el.attrs.kind === 'namespace'
    && !elements(el).some((kid) => kid.name === 'sectiondef' || kid.name.startsWith('inner'))
    && !DESCRIPTIONS.some((name) => textOf(child(el, name)).trim());
}

/** Whether a page is a whole Markdown file, and not a \page inside a source file. */
function isWholeFile(page: El): boolean {
  if (page.attrs.id === 'indexpage' || page.attrs.id?.startsWith('md_')) return true;
  return Array.from(leadingAnchors(page)).some((anchor) => anchorName(anchor.attrs.id ?? '').startsWith('md_'));
}

/** "a::B::c" is inside "a::B". Takes names as Doxygen writes them. */
export const parentScope = (raw: string): string => splitScopes(raw).slice(0, -1).join('::');
