/** Doxygen XML as a small tree that keeps the order of mixed content, which is where the prose lives. */
import { XMLParser } from 'fast-xml-parser';

export interface El {
  name: string;
  attrs: Record<string, string>;
  kids: Node[];
}
export type Node = El | string;

// Entities are decoded here, not by the library: it caps how many a document may hold, and a big source listing exceeds it.
const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  trimValues: false,
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: false,
  cdataPropName: '#cdata',
});

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decode(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, dec, name) => {
    if (name) return NAMED[name] ?? whole;
    return String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec));
  });
}

type Raw = Record<string, any>;

function convert(raw: Raw[]): Node[] {
  const nodes: Node[] = [];
  for (const item of raw) {
    for (const key in item) {
      if (key === ':@') continue;
      if (key === '#text') nodes.push(decode(String(item[key])));
      else if (key === '#cdata') nodes.push(item[key].map((part: Raw) => part['#text']).join(''));
      else if (!key.startsWith('?')) {
        const attrs: Record<string, string> = item[':@'] ?? {};
        for (const name in attrs) attrs[name] = decode(attrs[name]!);
        nodes.push({ name: key, attrs, kids: convert(item[key]) });
      }
    }
  }
  return nodes;
}

/** Root element of a document. */
export function parseXml(xml: string): El {
  const root = convert(parser.parse(xml)).find((node): node is El => typeof node !== 'string');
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
