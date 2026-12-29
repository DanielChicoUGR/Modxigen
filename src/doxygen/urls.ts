/** Readable, stable and unique URLs and anchors. */
import { createHash } from 'node:crypto';
import { hiddenIn, isAnonymous, splitScopes } from './names';

const stripAccents = (text: string): string =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');

/** For headings and page names: "Instalación rápida" becomes "instalacion-rapida". */
export const slug = (text: string): string =>
  stripAccents(text).toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';

/** One folder of a URL. Keeps case and dots, because file names have both. */
const segment = (text: string): string =>
  stripAccents(text).replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/^[-.]+|-+$/g, '') || 'x';

/** No disk takes names of more than 255 bytes. Long ones keep their start, and a hash tells them apart. */
function fitting(name: string): string {
  const bytes = Buffer.from(name);
  if (bytes.length <= 120) return name;
  const start = bytes.subarray(0, 110).toString().replace(/[\uFFFD-]+$/, '');
  return `${start}-${createHash('sha256').update(name).digest('hex').slice(0, 8)}`;
}

/** "RingBuffer< T *, 0 >" becomes "RingBuffer-T-ptr-0". */
function scopeSegment(part: string): string {
  const hidden = hiddenIn(part);
  if (hidden) return segment(`anonymous-${hidden}`);
  if (isAnonymous(part)) return 'anonymous';
  return segment(part.replace(/\*/g, ' ptr ').replace(/&&/g, ' rref ').replace(/&/g, ' ref '));
}

/**
 * Hands out folders. Two different keys never get the same URL, not even on a disk that ignores case, and what hangs
 * from a renamed folder is renamed with it.
 */
export class UrlTree {
  private readonly owners = new Map<string, string>();
  private readonly urls = new Map<string, string>();

  claim(parent: string, name: string, key: string, hint?: string): string {
    const known = this.urls.get(key);
    if (known) return known;
    const candidates = hint ? [name, `${name}-${hint}`] : [name];
    for (let n = 0; ; n++) {
      const url = `${parent}${fitting(candidates[n] ?? `${name}-${n - candidates.length + 2}`)}/`;
      const folded = url.toLowerCase();
      if (this.owners.has(folded)) continue;
      this.owners.set(folded, key);
      this.urls.set(key, url);
      return url;
    }
  }

  /** Path of a file or folder under `root` ("/files/" or "/source/"). */
  path(root: string, path: string): string {
    let url = root;
    let key = root;
    for (const part of path.split('/')) {
      key += `${part}/`;
      url = this.claim(url, segment(part), key);
    }
    return url;
  }

  /** Qualified name, as Doxygen writes it. `kind` tells `class Foo` from `namespace foo` if they collide. */
  scope(name: string, kind?: string): string {
    const parts = splitScopes(name);
    let url = '/api/';
    let key = 'scope:';
    parts.forEach((part, i) => {
      key += `${part}::`;
      url = this.claim(url, scopeSegment(part), key, i === parts.length - 1 ? kind : undefined);
    });
    return url;
  }
}

const OPERATORS: Record<string, string> = {
  '()': 'call', '[]': 'subscript', '->': 'arrow', '->*': 'arrow-star', '=': 'assign', '==': 'eq', '!=': 'ne', '<': 'lt',
  '>': 'gt', '<=': 'le', '>=': 'ge', '<=>': 'compare', '+': 'plus', '-': 'minus', '*': 'star', '/': 'slash', '%': 'mod',
  '^': 'xor', '&': 'amp', '|': 'pipe', '~': 'tilde', '!': 'not', '&&': 'and', '||': 'or', '++': 'inc', '--': 'dec',
  '<<': 'shl', '>>': 'shr', ',': 'comma', '+=': 'plus-assign', '-=': 'minus-assign', '*=': 'star-assign',
  '/=': 'slash-assign', '%=': 'mod-assign', '^=': 'xor-assign', '&=': 'amp-assign', '|=': 'pipe-assign',
  '<<=': 'shl-assign', '>>=': 'shr-assign',
};

/** Anchor of a member before making it unique: "lookup", "operator-eq", "destructor". */
export function memberAnchor(name: string, kind: string): string {
  if (isAnonymous(name)) return kind;
  if (name.startsWith('~')) return 'destructor';
  const operator = /^operator\s*(\W.*)$/.exec(name);
  if (operator) {
    const symbol = operator[1]!.trim();
    if (symbol.startsWith('""')) return `operator-literal-${segment(symbol.slice(2))}`;
    if (OPERATORS[symbol]) return `operator-${OPERATORS[symbol]}`;
  }
  return segment(name);
}

/** The ids of one page. */
export class PageIds {
  private readonly taken = new Set<string>();

  take(wanted: string): string {
    let id = wanted;
    for (let n = 2; this.taken.has(id); n++) id = `${wanted}-${n}`;
    this.taken.add(id);
    return id;
  }
}
