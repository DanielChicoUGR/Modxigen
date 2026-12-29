/** Doxygen XML as a small tree that keeps the order of mixed content, which is where the prose lives. */

export interface El {
  name: string;
  attrs: Record<string, string>;
  kids: Node[];
}
export type Node = El | string;

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decode(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, dec, name) => {
    if (name) return NAMED[name] ?? whole;
    return String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec));
  });
}

/** The end of an element, its start, CDATA, or something to skip: comments, declarations and processing instructions. */
const TAG = /<(?:\/([\w:.-]+)\s*|([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)|!--[^]*?--|!\[CDATA\[([^]*?)\]\]|[?!][^>]*)>/g;
const NOTHING = Object.freeze({}) as Record<string, string>;

/** Listings are most of the XML and are needed once: they stay as text until then, or a big project would not fit in memory. */
class Listing implements El {
  readonly name = 'programlisting';
  constructor(readonly attrs: Record<string, string>, private readonly xml: string) {}
  get kids(): Node[] { return parse(this.xml); }
}

function attributes(text: string): Record<string, string> {
  if (!text) return NOTHING;
  const attrs: Record<string, string> = {};
  for (const [, name, value] of text.matchAll(/([\w:.-]+)\s*=\s*("[^"]*"|'[^']*')/g)) attrs[name!] = decode(value!.slice(1, -1));
  return attrs;
}

function parse(xml: string): Node[] {
  const top: Node[] = [];
  const open: El[] = [];
  let kids = top;
  let at = 0;
  TAG.lastIndex = 0;
  for (let tag; (tag = TAG.exec(xml)); ) {
    const [whole, end, start, attrs, isEmpty, raw] = tag;
    if (tag.index > at) kids.push(decode(xml.slice(at, tag.index)));
    at = tag.index + whole.length;
    if (raw !== undefined) kids.push(raw);
    else if (end !== undefined) {
      open.pop();
      kids = open[open.length - 1]?.kids ?? top;
    } else if (start !== undefined) {
      const close = start === 'programlisting' && !isEmpty ? xml.indexOf('</programlisting>', at) : -1;
      if (close >= 0) {
        kids.push(new Listing(attributes(attrs!), xml.slice(at, close)));
        at = TAG.lastIndex = close + '</programlisting>'.length;
        continue;
      }
      const el: El = { name: start, attrs: attributes(attrs!), kids: [] };
      kids.push(el);
      if (isEmpty) continue;
      open.push(el);
      kids = el.kids;
    }
  }
  if (at < xml.length) kids.push(decode(xml.slice(at)));
  return top;
}

/** Root element of a document. */
export function parseXml(xml: string): El {
  const root = parse(xml).find((node): node is El => typeof node !== 'string');
  if (!root) throw new Error('empty XML document');
  return root;
}

export const isEl = (node: Node): node is El => typeof node !== 'string';

export const elements = (el: El): El[] => el.kids.filter(isEl);

export const children = (el: El | undefined, name: string): El[] =>
  el ? el.kids.filter((kid): kid is El => isEl(kid) && kid.name === name) : [];

export const child = (el: El | undefined, name: string): El | undefined =>
  el?.kids.find((kid): kid is El => isEl(kid) && kid.name === name);

/** All the text inside an element, markup removed. */
export function textOf(node: Node | undefined): string {
  if (node === undefined) return '';
  if (typeof node === 'string') return node;
  if (node.name === 'sp') return String.fromCharCode(Number(node.attrs.value ?? 32));
  return node.kids.map(textOf).join('');
}

/** Trimmed text of a child element, or undefined when it is missing or blank. */
export const field = (el: El | undefined, name: string): string | undefined =>
  textOf(child(el, name)).trim() || undefined;
