/**
 * Declarations as HTML: one string per line, for the `.signature` class. Types link to their page, and long parameter
 * lists take a line each, as clang-format would write them.
 */
import type { BaseRef, Compound, Inline, Member, Param, TokenClass } from '../../model/types';
import { compound, urlOf } from '../../lib/site';
import { href } from '../../lib/url';
import { escapeHtml, plainText } from '../rich/html';

/** Longest declaration that stays on one line. */
const LINE = 84;
const LONG_VALUE = 72;

const KEYWORDS = new Set(
  ('alignas auto class concept const consteval constexpr constinit decltype default delete enum explicit extern final friend '
  + 'inline mutable new noexcept operator override private protected public register requires static struct template '
  + 'this thread_local typedef typename union using virtual volatile abstract def fun function func interface let out ref '
  + 'readonly sealed throw throws val var true false nullptr null None True False self and or not').split(' '),
);
const TYPE_WORDS = new Set('void bool char short int long float double signed unsigned wchar_t char8_t char16_t char32_t'.split(' '));

const span = (k: TokenClass, text: string): string => `<span class="tok-${k}">${escapeHtml(text)}</span>`;
const nameHtml = (text: string): string => `<span class="name">${escapeHtml(text)}</span>`;

/** Colors a piece of C++ or alike. `names` is how to paint identifiers: as types, or as nothing in particular. */
export function tokens(text: string, names: 'type' | 'plain' = 'type'): string {
  return text.replace(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_~]\w*)|((?<!\w)\d[\w.']*)|([^\w"']+|.)/gs,
    (_, string?: string, word?: string, number?: string, other?: string) => {
      if (string) return span('string', string);
      if (number) return span('number', number);
      if (word === undefined) return escapeHtml(other ?? '');
      if (KEYWORDS.has(word)) return span('keyword', word);
      return TYPE_WORDS.has(word) || names === 'type' ? span('type', word) : escapeHtml(word);
    });
}

/** "T &" is written "T&": the space only separates words in Doxygen's output. In "A && B" it is of the author. */
const tight = (type: string): string => type.replace(/\s+(?=[*&]+(?:(?:const|volatile|restrict)\b|(?![*&]|\s*[\w(!:])))/g, '');

/** A type or, with `names` as "plain", a value, with its links. */
export function linked(inlines: Inline[], names: 'type' | 'plain' = 'type'): string {
  return inlines.map((inline, i) => {
    if (inline.t === 'text') {
      const isBeforeLink = i < inlines.length - 1;
      return tokens(names === 'plain' ? inline.v : tight(isBeforeLink ? `${inline.v}_` : inline.v).slice(0, isBeforeLink ? -1 : undefined), names);
    }
    if (inline.t !== 'ref') return tokens(plainText([inline]), names);
    const url = urlOf(inline.id);
    const text = escapeHtml(plainText(inline.c));
    return url ? `<a href="${escapeHtml(href(url))}">${text}</a>` : text;
  }).join('');
}

const lengthOf = (inlines: Inline[] | undefined): number => (inlines ? plainText(inlines).length : 0);

/** Space between a type and the name it declares. None in "void(*callback)". */
function gap(type: Inline[]): string {
  const text = plainText(type);
  return text === '' || /\([^()]*[*&^]\s*$/.test(text) ? '' : ' ';
}

function paramHtml(param: Param): string {
  const { type, name, after = [], default: value } = param;
  return linked(type) + (name ? gap(type) + escapeHtml(name) : '') + linked(after)
    + (value ? ` = ${linked(value, 'plain')}` : '');
}
const paramLength = (param: Param): number =>
  typeText(param.type).length + param.name.length + lengthOf(param.after) + 1 + (param.default ? lengthOf(param.default) + 3 : 0) + 2;

/** Short form for an index: names and types without links, because the name already is one. */
export const paramsText = (params: Param[]): string => `(${params.map((p) => {
  const type = tight(plainText(p.type));
  return `${type}${p.name ? gap(p.type) + p.name : ''}${typeText(p.after ?? [])}`;
}).join(', ')})`;

export const typeText = (type: Inline[]): string => tight(plainText(type)).trim();

/** "void(*" and ")(int)": what a function that returns a pointer to a function has at each side of its name and arguments. */
function returned({ type, suffix }: Member): [string, string] | undefined {
  const parts = suffix.startsWith('(') && /^(.*?\([^()]*[*&])(\).*)$/s.exec(typeText(type));
  return parts ? [parts[1]!, parts[2]!] : undefined;
}

/** Type of a variable with what is written after its name: "int[4]", "void(*)(int)". */
export function fullType(member: Member): string {
  const parts = returned(member);
  if (parts) return parts[0] + member.suffix + parts[1];
  return typeText(member.type) + (/^[[()]/.test(member.suffix) ? member.suffix : '');
}

function templateLines(template: Param[] | undefined, requires?: Inline[]): string[] {
  if (!template) return [];
  const lines = [`${span('keyword', 'template')} &lt;${template.map(paramHtml).join(', ')}&gt;`];
  if (requires) lines.push(`${span('keyword', 'requires')} ${linked(requires, 'plain')}`);
  return lines;
}

/** The value of a variable, if it is short enough for the declaration. */
export const shortValue = (member: Member): Inline[] | undefined =>
  member.initializer && lengthOf(member.initializer) <= LONG_VALUE && !plainText(member.initializer).includes('\n')
    ? member.initializer : undefined;

const ENDINGS = /^= /;
/** Doxygen marks as inline every function with its body in the class, whether or not it says so. */
const isInClass = (member: Member): boolean => {
  const kind = compound(member.owner)?.kind;
  return kind !== 'namespace' && kind !== 'file' && kind !== 'group';
};

export function memberSignature(member: Member): string[] {
  const { kind, name, type, params, suffix, modifiers } = member;
  const shownName = name || '…';
  if (kind === 'define') {
    const args = params.length > 0 ? `(${params.map((p) => escapeHtml(p.name || plainText(p.type))).join(', ')})` : '';
    const value = shortValue(member);
    return [`${span('preprocessor', '#define')} ${nameHtml(shownName)}${args}${value ? ` ${linked(value, 'plain')}` : ''}`];
  }
  if (kind === 'enum') {
    const base = type.length > 0 ? ` : ${linked(type)}` : '';
    return [`${span('keyword', member.strong ? 'enum class' : 'enum')} ${nameHtml(shownName)}${base}`];
  }
  const lines = templateLines(member.template);
  if (kind === 'typedef') {
    // "using" reads left to right; a function pointer only works the old way.
    const isOld = suffix !== '' || gap(type) === '';
    const target = linked(type);
    return [...lines, isOld
      ? `${span('keyword', 'typedef')} ${target}${gap(type)}${nameHtml(shownName)}${tokens(suffix)}`
      : `${span('keyword', 'using')} ${nameHtml(shownName)} = ${target}`];
  }

  const before = modifiers.filter((word) => !ENDINGS.test(word) && !(word === 'inline' && (isInClass(member) || modifiers.includes('constexpr'))));
  const attributes = before.includes('nodiscard') ? '[[nodiscard]] ' : '';
  // Accessors of a C# property go after its name.
  const accessors = kind === 'property' ? before.filter((word) => /\b(get|set|init)$/.test(word)) : [];
  const words = before.filter((word) => !['nodiscard', 'mutable'].includes(word) && !accessors.includes(word)
    // C++ writes it at the end, Java and C# at the start.
    && !(word === 'final' && /\bfinal\b/.test(suffix)));
  if (before.includes('mutable')) words.push('mutable');
  if (kind === 'friend') words.unshift('friend');
  const typeHtml = linked(type);
  const head = attributes + words.map((word) => `${span('keyword', word)} `).join('') + typeHtml + (typeHtml ? gap(type) : '') + nameHtml(shownName);
  const ending = modifiers.filter((word) => ENDINGS.test(word)).map((word) => ` ${tokens(word, 'plain')}`).join('');
  const isCallable = params.length > 0 || kind === 'function' || kind === 'signal' || kind === 'slot' || (kind === 'friend' && !/^(class|struct|union)?$/.test(typeText(type)));
  const parts = returned(member);
  if (parts) return [...lines, `${attributes}${words.map((word) => `${span('keyword', word)} `).join('')}${tokens(parts[0])}${nameHtml(shownName)}${tokens(suffix)}${tokens(parts[1])}`];
  if (!isCallable) {
    const value = shortValue(member);
    // Bits of a field are written after a space, an array is not.
    return [...lines, head + (/^\w|^:/.test(suffix) ? ' ' : '') + tokens(suffix) + (value ? ` ${linked(value, 'plain')}` : '')
      + (accessors.length > 0 ? ` { ${accessors.map((word) => `${tokens(word, 'plain')};`).join(' ')} }` : '')];
  }

  const tail = `)${suffix && !suffix.startsWith(')') ? ' ' : ''}${tokens(suffix)}${ending}`;
  const length = attributes.length + words.join(' ').length + typeText(type).length + shownName.length + suffix.length
    + params.reduce((sum, param) => sum + paramLength(param), 0) + 6;
  if (length <= LINE || params.length === 0) return [...lines, `${head}(${params.map(paramHtml).join(', ')}${tail}`];
  return [
    ...lines, `${head}(`,
    ...params.map((param, i) => `    ${paramHtml(param)}${i < params.length - 1 ? ',' : ''}`),
    tail,
  ];
}

const baseHtml = (base: BaseRef): string => {
  const url = base.id && urlOf(base.id);
  const name = url ? `<a href="${escapeHtml(href(url))}">${escapeHtml(base.name)}</a>` : tokens(base.name);
  return `${base.access === 'package' ? '' : `${span('keyword', base.access)} `}${base.virtual ? `${span('keyword', 'virtual')} ` : ''}${name}`;
};

const DECLARED: Partial<Record<Compound['kind'], string>> = {
  class: 'class', struct: 'struct', union: 'union', interface: 'interface', exception: 'exception', protocol: '@protocol',
  category: '@interface',
};

/** How to include and declare a type. Empty for what is not a type, and for concepts, which have their own code. */
export function compoundSignature(c: Compound): string[] {
  const include = c.includes[0];
  const url = include?.id && urlOf(include.id);
  const file = include && escapeHtml(include.name);
  const lines = include
    ? [`${span('preprocessor', '#include')} ${include.local ? '&quot;' : '&lt;'}${url ? `<a href="${escapeHtml(href(url))}">${file}</a>` : file}${include.local ? '&quot;' : '&gt;'}`]
    : [];
  const word = DECLARED[c.kind];
  if (!word) return lines;
  const bases = c.bases.map(baseHtml).join(', ');
  return [
    ...lines, ...templateLines(c.template, c.requires),
    `${span('keyword', word)} ${nameHtml(c.anonymous ? '' : c.title)}${c.modifiers.includes('final') ? ` ${span('keyword', 'final')}` : ''}${bases ? ` : ${bases}` : ''}`,
  ];
}

export const signatureHtml = (lines: string[]): string => lines.map((line) => `<code>${line}</code>`).join('');
