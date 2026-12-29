/**
 * The model, loaded once per build. Importing this module also sets the language of the interface, so pages must not
 * read texts with `t()` before it.
 */
import { readFileSync } from 'node:fs';
import type { SiteConfig } from '../cli/config';
import type { Frame } from '../components/shell/types';
import type { Compound, Id, Member, Site, SourceFile } from '../model/types';
import { setLanguage, t } from './i18n';


function readJson<T>(path: string | undefined): T | undefined {
  return path ? (JSON.parse(readFileSync(path, 'utf8')) as T) : undefined;
}

function loadSite(): Site {
  // astro.config.ts gives the variable a default, so it is only missing outside a build.
  const model = readJson<Site>(process.env.MODXIGEN_DATA);
  if (!model) throw new Error('MODXIGEN_DATA must point to the JSON file with the documentation model.');
  return model;
}

export const site: Site = loadSite();
/** What modxigen.json and the command line say, as the command leaves it in MODXIGEN_CONFIG. */
export const config: SiteConfig = { base: '/', links: [], ...readJson<Partial<SiteConfig>>(process.env.MODXIGEN_CONFIG) };

setLanguage(site.project.lang);

/** Every compound, in the order of the model. */
export const compounds: Compound[] = Object.values(site.compounds);

const members = new Map<Id, Member>();
/** Enum values are linkable but live inside their enumeration. */
const valueOwners = new Map<Id, Member>();
for (const owner of compounds) {
  for (const section of owner.sections) {
    for (const member of section.members) {
      // A member can be listed in several compounds; the copy of the one that documents it is the reference.
      if (!members.has(member.id) || member.owner === owner.id) members.set(member.id, member);
      for (const value of member.enumValues) valueOwners.set(value.id, member);
    }
  }
}

export const compound = (id: Id | undefined): Compound | undefined => (id === undefined ? undefined : site.compounds[id]);
export const memberOf = (id: Id): Member | undefined => members.get(id);
/** The enumeration a value belongs to. */
export const enumOf = (valueId: Id): Member | undefined => valueOwners.get(valueId);
/** Root-relative URL without the deployment base: pass it through `href()`, or to a component that does. */
export const urlOf = (id: Id): string | undefined => site.urls[id];
export const nameOf = (id: Id): string => site.names[id] ?? site.compounds[id]?.name ?? members.get(id)?.qualified ?? id;

const sourcesByPath = new Map<string, SourceFile>(Object.values(site.sources).map((source) => [source.path, source]));
export const sourceOf = (path: string | undefined): SourceFile | undefined =>
  path === undefined ? undefined : sourcesByPath.get(path);

/** URL of a line of code, or nothing when the project does not publish that file or the line does not exist. */
export function sourceUrl(path: string | undefined, line?: number): string | undefined {
  const source = sourceOf(path);
  if (!source) return undefined;
  return line && line <= source.lines.length ? `${source.url}#L${line}` : source.url;
}

/** Address of a file of the project in its repository, in the form GitHub uses. `path` is already encoded for an address. */
export const inRepository = (path: string): string | undefined =>
  config.repository && `${config.repository.replace(/\/+$/, '')}/blob/HEAD/${path}`;

const has = (...kinds: Compound['kind'][]): boolean => compounds.some((c) => kinds.includes(c.kind));

/** The same on every page. Sections the project does not have are left out. */
export const frame: Frame = {
  project: site.project,
  generator: site.generator,
  sections: [
    { id: 'home', label: t('nav.home'), url: '/' },
    ...(compounds.some((c) => c.kind === 'page' && c.id !== site.home) ? [{ id: 'guides', label: t('nav.guides'), url: '/guide/' }] : []),
    ...(compounds.some((c) => c.url.startsWith('/api/')) ? [{ id: 'api', label: t('nav.api'), url: '/api/' }] : []),
    ...(has('file') ? [{ id: 'files', label: t('nav.files'), url: '/files/' }] : []),
    ...(has('group') ? [{ id: 'groups', label: t('nav.groups'), url: '/groups/' }] : []),
    ...(has('example') ? [{ id: 'examples', label: t('nav.examples'), url: '/examples/' }] : []),
  ],
  accent: config.accent,
  repository: config.repository,
  links: config.links,
};
