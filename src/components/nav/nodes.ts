/** The trees of the left column, built once per build from the model. */
import type { Compound, Id } from '../../model/types';
import type { AnyKind } from '../../lib/i18n';
import { compound, compounds, site, sourceOf } from '../../lib/site';

export interface NavNode {
  label: string;
  /** Root-relative URL from the model. */
  url: string;
  kind: AnyKind;
  /** What it stands for; an enumeration has none. */
  compound?: Compound;
  children: NavNode[];
}

const natural = new Intl.Collator(site.project.lang, { numeric: true, sensitivity: 'base' });
const byLabel = (a: NavNode, b: NavNode) => natural.compare(a.label, b.label);
const existing = (ids: Id[]): Compound[] => ids.flatMap((id) => compound(id) ?? []);
const leaf = (c: Compound, children: NavNode[] = []): NavNode => ({ label: c.title, url: c.url, kind: c.kind, compound: c, children });

function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
}

type FileUrl = (file: Compound) => string;
const folderOf = (file: Compound): string => file.name.slice(0, file.name.lastIndexOf('/'));

/** Files that Doxygen leaves out of their folder, which it does with Markdown, by the path of that folder. */
const strays = once(() => {
  const folders = new Set(compounds.filter((c) => c.kind === 'dir').map((c) => c.name));
  return Map.groupBy(existing(site.roots.files), (file) => (folders.has(folderOf(file)) ? folderOf(file) : ''));
});

/** Folders first, then files, as in a file manager. */
const contents = (dirs: Id[], files: Compound[], urlOf: FileUrl): NavNode[] => [
  ...existing(dirs).map((d) => leaf(d, folderNodes(d, urlOf))).sort(byLabel),
  ...files.map((f) => ({ ...leaf(f), url: urlOf(f) })).sort(byLabel),
];

/** What is in a folder, all the way down. */
export const folderNodes = (dir: Compound, urlOf: FileUrl = (f) => f.url): NavNode[] =>
  contents(dir.inner.dirs, [...existing(dir.inner.files), ...(strays().get(dir.name) ?? [])], urlOf);
const allNodes = (urlOf: FileUrl): NavNode[] =>
  // Without its folder in the tree, a file needs its whole path.
  contents(site.roots.dirs, strays().get('') ?? [], urlOf).map((node) => (node.kind === 'file' ? { ...node, label: node.compound!.name } : node));

export const filesTree = once(() => allNodes((f) => f.url));
/** The same tree for someone reading code: files open their source, not their documentation. */
export const sourceTree = once(() => allNodes((f) => sourceOf(f.name)?.url ?? f.url));

/** Enumerations are members in Doxygen, but a reader looks for them among the types. */
const enumsOf = (c: Compound): NavNode[] =>
  c.sections.flatMap((s) => s.members).filter((m) => m.kind === 'enum' && m.name !== '' && m.owner === c.id)
    .map((m) => ({ label: m.name, url: m.url, kind: 'enum', children: [] }));

function typeNodes(namespaces: Id[], types: Id[], enums: NavNode[]): NavNode[] {
  const spaces = existing(namespaces);
  const branch = (c: Compound) => leaf(c, typeNodes(c.inner.namespaces, [...c.inner.concepts, ...c.inner.classes], enumsOf(c)));
  return [
    ...spaces.filter((c) => !c.anonymous).map(branch).sort(byLabel),
    ...[...existing(types).map(branch), ...enums].sort(byLabel),
    ...spaces.filter((c) => c.anonymous).map(branch).sort(byLabel),
  ];
}

export const apiTree = once(() => typeNodes(
  site.roots.namespaces, [...site.roots.concepts, ...site.roots.classes],
  // Enumerations outside any namespace belong to their file.
  compounds.filter((c) => c.kind === 'file').flatMap(enumsOf),
));

/** Lists that Doxygen makes from \todo and the like. They are useful, but nobody starts there. */
export const LISTS = new Set(['todo', 'bug', 'test', 'deprecated']);
const pageNodes = (ids: Id[]): NavNode[] =>
  existing(ids).filter((c) => c.id !== site.home).map((c) => leaf(c, pageNodes(c.inner.pages)));
/** Guides keep the order the project gives them. */
export const guidesTree = once(() => {
  // Subpages of the main page would have no way in, because the main page itself is not a guide.
  const underHome = compound(site.home)?.inner.pages ?? [];
  const all = [...new Set([...site.roots.pages, ...underHome])];
  return pageNodes([...all.filter((id) => !LISTS.has(id)), ...all.filter((id) => LISTS.has(id))]);
});

const groupNodes = (ids: Id[]): NavNode[] => existing(ids).map((c) => leaf(c, groupNodes(c.inner.groups)));
export const groupsTree = once(() => groupNodes(site.roots.groups));
export const examplesTree = once(() => existing(site.roots.examples).map((c) => leaf(c)));

/** A tree as a list in reading order. */
export const flatten = (nodes: NavNode[], depth = 0): (NavNode & { depth: number })[] =>
  nodes.flatMap((node) => [{ ...node, depth }, ...flatten(node.children, depth + 1)]);
