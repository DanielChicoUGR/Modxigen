/** How a compound is laid out on its page: which groups its members form, in what order and with what ids. */
import type { Access, Block, Compound, CompoundKind, Doc, Id, Member, Section } from '../../model/types';
import { kindPlural, t, type AnyKind } from '../../lib/i18n';
import { withoutScope } from '../../lib/graphviz';
import { compound, nameOf } from '../../lib/site';
import type { OutlineItem } from '../shell/types';

const TYPES = new Set<CompoundKind>([
  'class', 'struct', 'union', 'interface', 'concept', 'enum', 'exception', 'protocol', 'category', 'service', 'singleton', 'type',
]);
export const isType = (c: Compound): boolean => TYPES.has(c.kind);

export interface MemberGroup {
  /** Element id. The double hyphen keeps it apart from anchors of the model. */
  id: string;
  title: string;
  description: Block[];
  access: Access;
  members: Member[];
}

function sectionTitle(section: Section, inType: boolean): string {
  if (section.title) return section.title;
  if (inType && section.kind === 'functions') return t(section.static ? 'section.staticFunctions' : 'section.memberFunctions');
  if (inType && section.kind === 'variables') return t(section.static ? 'section.staticVariables' : 'section.memberVariables');
  // The types themselves have their own list above, and two called "Types" would be confusing.
  if (section.kind === 'types' && section.members.every((member) => member.kind === 'typedef')) return kindPlural('typedef');
  return t(`section.${section.kind}`);
}

const slug = (text: string): string => text.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');

/** What a user can touch has a group per section. Protected and private members are one group each: fewer people need them. */
export function memberGroups(c: Compound): MemberGroup[] {
  const inType = isType(c);
  const groups = new Map<string, MemberGroup>();
  c.sections.forEach((section, i) => {
    const hidden = section.access === 'protected' || section.access === 'private' ? section.access : undefined;
    // Two groups of the author may have the same title and different descriptions.
    const key = hidden && !section.title ? hidden : `${section.title ? `${i}-` : ''}${sectionTitle(section, inType)}-${section.access}`;
    const known = groups.get(key);
    if (known) known.members.push(...section.members);
    else {
      const title = hidden && !section.title ? t(`section.${hidden}`) : sectionTitle(section, inType);
      groups.set(key, { id: '', title, description: section.description ?? [], access: section.access, members: [...section.members] });
    }
  });
  const taken = new Set<string>();
  return Array.from(groups.values(), (group) => {
    const base = `members--${slug(group.title) || 'group'}`;
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return { ...group, id };
  });
}

/** Members of a group that this page documents. The others are only listed, with a link to the page that does. */
export const documentedHere = (c: Compound, group: MemberGroup): Member[] => group.members.filter((member) => member.owner === c.id);

export function kindOf(member: Member): AnyKind {
  if (member.kind !== 'function') return member.kind;
  const { name } = member;
  const owner = compound(member.owner);
  if (owner && isType(owner) && name === owner.title.replace(/<.*/s, '')) return 'constructor';
  if (name.startsWith('~')) return 'destructor';
  return /^operator\b(?!\s*$)/.test(name) ? 'operator' : 'function';
}

/** Its declaration says everything about it except the comment, so it needs no title of its own. */
export const isCompact = (member: Member): boolean =>
  ['variable', 'typedef', 'property', 'define', 'event', 'other', 'friend'].includes(member.kind);

export const isDocumented = (doc: Doc): boolean =>
  doc.brief.length > 0 || doc.body.length > 0 || hasSections(doc);

export const hasContract = (doc: Doc): boolean => doc.pre.length + doc.post.length + doc.invariant.length > 0;

/** Anything DocSections would show apart from the contract. */
export const hasSections = (doc: Doc): boolean =>
  doc.tparams.length + doc.params.length + doc.returns.length + doc.retvals.length + doc.throws.length
  + doc.see.length + doc.since.length + doc.other.length > 0 || hasContract(doc);

/** Name of something as it is said from inside `scope`: "Store::find" instead of "cache::Store::find". */
export function nameFrom(scope: string, id: Id): string {
  return withoutScope(nameOf(id), scope);
}

/** Namespace a compound lives in, or its own name if it is one. */
export function namespaceOf(c: Compound): string {
  let at: Compound | undefined = c;
  while (at && at.kind !== 'namespace') at = compound(at.parent);
  return at?.name ?? '';
}

const isAnonymous = (id: Id): boolean => compound(id)?.anonymous ?? false;

/** Compounds listed on a page, in groups that a reader tells apart. */
export function innerGroups(c: Compound): { id: string; title: string; ids: Id[] }[] {
  const { groups, namespaces, concepts, classes, files, dirs, pages } = c.inner;
  return [
    { id: 'inner--groups', title: kindPlural('group'), ids: groups },
    { id: 'inner--namespaces', title: kindPlural('namespace'), ids: [...namespaces.filter((id) => !isAnonymous(id)), ...namespaces.filter(isAnonymous)] },
    { id: 'inner--types', title: isType(c) ? t('section.nested') : t('section.types'), ids: [...concepts, ...classes] },
    { id: 'inner--files', title: kindPlural('file'), ids: [...dirs, ...files] },
    { id: 'inner--pages', title: kindPlural('page'), ids: pages },
  ].filter((group) => group.ids.length > 0);
}

/** Outline entries for the members of a page. Overloads count once. */
export function memberOutline(c: Compound, groups: MemberGroup[]): OutlineItem[] {
  return groups.flatMap((group) => {
    const members = documentedHere(c, group);
    if (members.length === 0) return [];
    const seen = new Set<string>();
    const names = members.filter((member) => member.name !== '' && !seen.has(member.name) && seen.add(member.name));
    return [
      { id: group.id, text: group.title },
      // Private members are for whoever maintains the class: the group is enough to get there.
      ...(group.access === 'private' ? [] : names.map((member) => ({ id: member.anchor, text: member.name, level: 3, code: true }))),
    ];
  });
}
