/** Functions, variables, types, macros… and the sections that list them. */
import type { Access, Id, Inline, MemberKind, Param, Section } from '../model/types';
import type { Resolve } from './code';
import { readableType, tightenBrackets } from './names';
import { plain, tidy } from './prose';
import { child, children, field, isEl, textOf, type El } from './xml';

const MEMBER_KINDS: Record<string, MemberKind> = {
  function: 'function', prototype: 'function', variable: 'variable', typedef: 'typedef', enum: 'enum', define: 'define',
  friend: 'friend', property: 'property', event: 'event', signal: 'signal', slot: 'slot',
};

export const memberKind = (el: El): MemberKind => MEMBER_KINDS[el.attrs.kind ?? ''] ?? 'other';

const ACCESSES = new Set(['public', 'protected', 'private', 'package']);
export const accessOf = (value: string | undefined): Access => (ACCESSES.has(value ?? '') ? (value as Access) : 'public');

/** Text with links and no other markup: types, default values, initializers. */
export function linkedText(el: El | undefined, resolve: Resolve, clean = readableType): Inline[] {
  if (!el) return [];
  return tidy(el.kids.map((kid): Inline => {
    const v = clean(textOf(kid));
    const id = isEl(kid) && kid.name === 'ref' ? resolve(kid.attrs.refid) : undefined;
    return id ? { t: 'ref', id, c: [{ t: 'text', v }] } : { t: 'text', v };
  }));
}

export const verbatim = (text: string): string => text;

/** Splits a type at a position of its text. */
function cut(type: Inline[], at: number): [Inline[], Inline[]] {
  const [before, after]: [Inline[], Inline[]] = [[], []];
  let start = 0;
  for (const inline of type) {
    const text = plain([inline]);
    const end = start + text.length;
    if (end <= at) before.push(inline);
    else if (start >= at) after.push(inline);
    else {
      before.push({ t: 'text', v: text.slice(0, at - start) });
      after.push({ t: 'text', v: text.slice(at - start) });
    }
    start = end;
  }
  return [before, after];
}

/** "(*)", "(&)" or "(Store::*)", where a pointer to a function or a reference to an array has its name. */
const POINTER = /\([^()]*[*&^](?:\s*(?:const|volatile))*\s*\)/;

/** Doxygen writes the name of a parameter apart from its type: "void(*)(int)" and "hook". This finds its place inside it. */
function aroundName(type: Inline[], name: string, array: string, args: string): [Inline[], Inline[]] {
  const text = plain(type);
  const found = POINTER.exec(text);
  const isTop = found && text.slice(0, found.index).split('<').length === text.slice(0, found.index).split('>').length;
  if (!found || !isTop) return [type, array ? [{ t: 'text', v: array }] : []];
  const end = found.index + found[0].length;
  const [before, after] = cut(type, end - 1);
  // The type leaves out a "const" that is there and does not say on which side of the parenthesis the array is.
  const written = new RegExp(`(\\([^()]*[*&^][^()]*?)\\b${name}(\\[[^()]*\\])?\\)`).exec(args);
  if (!written) return [before, [...after, { t: 'text', v: array }]];
  const isSame = written[1]!.trim() === found[0].slice(0, -1).trim();
  return [
    isSame ? before : [...cut(type, found.index)[0], { t: 'text', v: written[1]! }],
    [{ t: 'text', v: written[2] ?? '' }, ...after, { t: 'text', v: written[2] ? '' : array }],
  ];
}

/** `args` are the parameters as Doxygen writes them together. */
export function params(list: El[], resolve: Resolve, brief: (el: El) => Inline[], args = ''): Param[] {
  return list.flatMap((el): Param[] => {
    const type = linkedText(child(el, 'type'), resolve);
    const constraint = linkedText(child(el, 'typeconstraint'), resolve);
    let name = field(el, 'declname') ?? field(el, 'defname') ?? '';
    const typeText = textOf(child(el, 'type')).trim();
    // Python's "self" comes as a type, and so does the name in "typename T".
    if (typeText === name) type.length = 0;
    const template = !name && /^((?:typename|class)(?:\s*\.\.\.)?)\s+(\w+)$/.exec(typeText);
    if (template) {
      name = template[2]!;
      type.splice(0, type.length, { t: 'text', v: template[1]! });
    }
    // "void f(void)" has no parameters.
    if (typeText === 'void' && !name && list.length === 1) return [];
    const attributes = field(el, 'attributes');
    if (attributes) type.unshift({ t: 'text', v: `${attributes} ` });
    // Java: "T extends Comparable<T>".
    if (constraint.length && type.length) type.push({ t: 'text', v: ' extends ' }, ...constraint);
    const array = field(el, 'array') ?? '';
    const [before, after] = name ? aroundName(type, name, array, args) : [type, [{ t: 'text', v: array } as Inline]];
    const value = child(el, 'defval');
    const note = child(el, 'briefdescription');
    const noteText = note ? brief(note) : [];
    return [{
      type: tidy(constraint.length && !type.length ? constraint : before),
      name,
      ...(tidy(after).length ? { after: tidy(after) } : {}),
      ...(value ? { default: linkedText(value, resolve, verbatim) } : {}),
      ...(noteText.length ? { brief: noteText } : {}),
    }];
  });
}

/** Index after the parenthesis that closes the one at the start, or 0. */
function endOfArguments(args: string): number {
  if (!args.startsWith('(')) return 0;
  let depth = 0;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '(') depth++;
    else if (args[i] === ')' && --depth === 0) return i + 1;
  }
  return args.length;
}

const FLAGS = [
  'static', 'extern', 'constexpr', 'consteval', 'constinit', 'explicit', 'inline', 'mutable', 'thread_local', 'nodiscard',
  'final', 'sealed', 'new', 'optional', 'required', 'readonly', 'bound', 'constrained', 'transient', 'maybevoid',
  'maybedefault', 'maybeambiguous', 'removable', 'initonly',
];
const LEADING = /^(static|extern|constexpr|consteval|constinit|explicit|inline|mutable|thread_local|virtual|friend|final|abstract|synchronized)\s+/;

/** The parts of a signature that Doxygen spreads over attributes, the type and the end of the arguments. */
export function signature(el: El, resolve: Resolve): { type: Inline[]; suffix: string; modifiers: string[] } {
  const modifiers = new Set(FLAGS.filter((flag) => el.attrs[flag] === 'yes'));
  if (el.attrs.virt === 'virtual' || el.attrs.virt === 'pure-virtual') modifiers.add('virtual');
  for (const qualifier of children(el, 'qualifier')) modifiers.add(textOf(qualifier).trim());
  for (const accessor of ['read', 'write']) {
    const name = field(el, accessor);
    if (name) modifiers.add(`${accessor} ${name}`);
  }

  for (const access of ['', 'private', 'protected']) {
    for (const accessor of ['get', 'set']) {
      if (el.attrs[`${access}${accessor}table`] === 'yes') modifiers.add(`${access} ${accessor}`.trim());
    }
  }

  // Some keywords are also in the type. They are badges already, so they are not repeated there.
  const type = linkedText(child(el, 'type'), resolve);
  const first = type[0];
  if (first?.t === 'text') {
    for (let match; (match = LEADING.exec(`${first.v} `)); ) {
      if (match[1] !== 'friend') modifiers.add(match[1]!);
      first.v = first.v.slice(match[0].length);
    }
  }

  // With a trailing return type, the constraint of the function ends up glued to the type.
  let constraint = '';
  const end = type[type.length - 1];
  if (end?.t === 'text') {
    end.v = end.v.replace(/(?:^|\s+)requires\b.*$/s, (found) => {
      constraint = found.trim();
      return '';
    });
  }

  let args = field(el, 'argsstring') ?? '';
  // "void(*hook)(int)" comes as "void(*" and ")(int)", or since Doxygen 1.18 as "void(*)" and "(int)".
  if (args.startsWith('(') && end?.t === 'text' && /(?<!\))\([^()]*[*&^](?:\s*(?:const|volatile))*\s*\)$/.test(plain(type))) {
    end.v = end.v.trimEnd().slice(0, -1);
    args = `)${args}`;
  }
  // A function that returns a pointer to a function is a variable for Doxygen, and "typedef void Hook(int)" has no other
  // place for its arguments.
  const ownsArguments = ['variable', 'typedef'].includes(memberKind(el)) && !child(el, 'param');
  let suffix = args.slice(ownsArguments ? 0 : endOfArguments(args)).replace(/&(?=\w)/g, '& ').trim();
  suffix = suffix.replace(/\s*=\s*(0|default|delete)\s*$/, (_, value: string) => {
    modifiers.add(`= ${value}`);
    return '';
  });
  // Doxygen takes "noexcept(…)" out of the arguments, where it goes before "override" and "final".
  const { noexceptexpression } = el.attrs;
  if (noexceptexpression) {
    const last = /(?:(?:^|\s)(?:override|final))*$/.exec(suffix)!;
    suffix = `${suffix.slice(0, last.index)} noexcept(${tightenBrackets(noexceptexpression)})${last[0] && ` ${last[0].trim()}`}`.trim();
  }
  const bits = field(el, 'bitfield');
  const thrown = field(el, 'exceptions');
  const requires = field(el, 'requiresclause')?.replace(/^requires\b\s*/, '') ?? '';
  const pieces = [
    suffix,
    bits && `: ${bits}`,
    thrown && !suffix.includes(thrown) && thrown,
    constraint,
    requires && `requires ${requires}`,
  ];
  return { type: tidy(type), suffix: pieces.filter(Boolean).join(' '), modifiers: [...modifiers] };
}

const SECTION_KINDS: Record<string, Section['kind']> = {
  type: 'types', func: 'functions', attrib: 'variables', slot: 'slots', signal: 'signals', 'dcop-func': 'functions',
  property: 'properties', event: 'events', friend: 'friends', related: 'related', define: 'macros', prototype: 'functions',
  typedef: 'types', enum: 'enums', var: 'variables',
};

/** "protected-static-func" is an access, a flag and a kind. */
export function sectionHeader(kind: string): Pick<Section, 'kind' | 'access' | 'static'> {
  const match = /^(?:(public|protected|private|package)-)?(static-)?(.*)$/.exec(kind)!;
  return { kind: SECTION_KINDS[match[3]!] ?? 'custom', access: accessOf(match[1]), static: match[2] !== undefined };
}

/** Classes mix enums with the other types; namespaces do not. Here they are always apart. */
export function splitEnums(section: Section): Section[] {
  if (section.kind !== 'types') return section.members.length ? [section] : [];
  const enums = section.members.filter((member) => member.kind === 'enum');
  const others = section.members.filter((member) => member.kind !== 'enum');
  return [{ ...section, members: others }, { ...section, kind: 'enums' as const, members: enums }].filter((part) => part.members.length);
}

const ACCESS_ORDER: Access[] = ['public', 'package', 'protected', 'private'];
const KIND_ORDER: Section['kind'][] = [
  'custom', 'types', 'enums', 'functions', 'slots', 'signals', 'events', 'properties', 'variables', 'macros', 'related', 'friends',
];

/** What a user of the class can touch goes first. Doxygen's own order starts with private data. */
export const bySectionOrder = (a: Section, b: Section): number =>
  ACCESS_ORDER.indexOf(a.access) - ACCESS_ORDER.indexOf(b.access)
  || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
  || Number(a.static) - Number(b.static);

export function relatedIds(el: El, name: string, resolve: Resolve): Id[] {
  return Array.from(new Set(children(el, name).map((kid) => resolve(kid.attrs.refid)).filter((id): id is Id => !!id)));
}

