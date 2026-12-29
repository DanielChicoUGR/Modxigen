/** Names as Doxygen writes them, turned into names for people and for URLs. */

/** Splits "a::B< c::D >::e" at the "::" that are not inside brackets. */
export function splitScopes(name: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < name.length; i++) {
    const char = name[i]!;
    if ('<({['.includes(char)) depth++;
    else if ('>)}]'.includes(char)) depth--;
    else if (depth === 0 && char === ':' && name[i + 1] === ':') {
      parts.push(name.slice(start, i));
      start = i + 2;
      i++;
    }
  }
  parts.push(name.slice(start));
  return parts;
}

const HIDDEN_NAMESPACE = /^anonymous_namespace\{(.*)\}$/;
const NAMELESS = /@\d+|\.?__unnamed\d*__/;

/** What tells something without a name from the others: the file of a namespace, or the variable of a type ("[struct].origin"). */
export const hiddenIn = (part: string): string | undefined =>
  NAMELESS.test(part) ? undefined : (HIDDEN_NAMESPACE.exec(part) ?? /^\[\w+\]\.(.*)$/.exec(part))?.[1];

export const isAnonymous = (part: string): boolean => NAMELESS.test(part) || hiddenIn(part) !== undefined;

/** "std::vector< int >" is how Doxygen prints templates; nobody writes them like that. */
export const tightenBrackets = (text: string): string =>
  text.replace(/<\s+/g, '<').replace(/\s+>(?!=|\s*\d)/g, '>');

/** One component of a qualified name. `anonymous` is the word for it in the language of the site. */
function readablePart(part: string, anonymous: string): string {
  const hidden = hiddenIn(part);
  if (hidden) return `(${anonymous}: ${hidden})`;
  if (NAMELESS.test(part)) return `(${anonymous})`;
  // Doxygen marks the generic classes of C# ("Gauge-1-g") and the protocols of Objective-C ("Drawing-p").
  return tightenBrackets(part.replace(/-\d+-g$|-p$/, ''));
}

export interface ReadableName { full: string; last: string }

/** Unnamed namespaces are left out of the middle of a name, as in the code that uses it. */
export function readableName(name: string, separator: string, anonymous: string): ReadableName {
  const parts = splitScopes(name);
  const last = readablePart(parts.pop()!, anonymous);
  const scopes = parts.filter((part) => !HIDDEN_NAMESPACE.test(part)).map((part) => readablePart(part, anonymous));
  return { full: [...scopes, last].join(separator), last };
}

/** Titles come with the markup of the author as text: "Set up <tt>run</tt>". Only known pairs of tags are removed. */
export function withoutMarkup(title: string): string {
  const text = title.replace(/<(tt|code|kbd|em|i|b|strong|u|s|del|ins|sub|sup|small|span)(?:\s[^<>]*)?>(.*?)<\/\1>/gis, '$2');
  return text === title ? text : withoutMarkup(text);
}

/** Types that mention something without a name: "struct a::@123" reads "struct {…}". */
export const readableType = (text: string): string =>
  tightenBrackets(text.replace(/(?:[\w:{}.]*@\d+)+/g, '{…}').replace(/\w+::anonymous_namespace\{[^}]*\}::|anonymous_namespace\{[^}]*\}::/g, ''));

const DOTTED = new Set(['Java', 'Python', 'C#', 'D', 'JavaScript', 'VHDL', 'Slice']);
export const separatorOf = (language: string): string => (DOTTED.has(language) ? '.' : '::');

/** Undoes the escapes of Doxygen's identifiers that can appear in the name of an anchor. */
export function anchorName(id: string): string {
  const own = /^.*(?<!_)(?:__)*_1(?=.)/s.exec(id);
  const name = own ? id.slice(own[0].length) : id;
  return name.replace(/__|_2|_8|_01/g, (code) => ({ __: '_', _2: '/', _8: '.', _01: ' ' })[code]!);
}
