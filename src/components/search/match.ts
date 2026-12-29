/**
 * Finds names the way people type them: "rb" or "ringbuf" for RingBuffer, "run_f" for run_for, "cache::look" or
 * "cache look" for cache::Store::lookup. Pure functions, so that the ranking has tests.
 */
import type { AnyKind } from '../../lib/i18n';

export interface SymbolInfo {
  kind: AnyKind;
  name: string;
  scope: string;
  url: string;
  brief: string;
}
export interface Hit extends SymbolInfo {
  score: number;
  /** Positions of `name` that matched, for the highlight. */
  marks: number[];
  /** How many symbols share this name, scope and kind: overloads are one result. */
  same: number;
}

const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Order between results that match equally well. */
const weight: Partial<Record<AnyKind, number>> = {
  class: 9, struct: 9, concept: 9, interface: 9, union: 8, enum: 8, typedef: 7, namespace: 7, page: 7, group: 7, example: 6,
  function: 5, define: 5, file: 5, signal: 5, slot: 5, constructor: 1, destructor: 0, property: 4, dir: 3, variable: 2, enumValue: 2,
};

const isWordStart = (name: string, at: number): boolean =>
  at === 0 || !/[\p{L}\p{N}]/u.test(name[at - 1]!) || (/\p{Lu}/u.test(name[at]!) && !/\p{Lu}/u.test(name[at - 1]!))
  || (/\p{N}/u.test(name[at]!) && !/\p{N}/u.test(name[at - 1]!));

const range = (from: number, length: number): number[] => Array.from({ length }, (_, i) => from + i);

/**
 * Letters of `query` in order, each one either after the previous one or at the start of a word: "rbuf" is Ring_BUFfer,
 * but "ngu" is nothing. Returns the positions, or nothing.
 */
function hump(name: string, folded: string, query: string): number[] | undefined {
  const failed = new Set<number>();
  function from(q: number, after: number): number[] | undefined {
    if (q === query.length) return [];
    const key = q * (folded.length + 1) + after;
    if (failed.has(key)) return undefined;
    for (let at = after; at < folded.length; at += 1) {
      if (folded[at] !== query[q] || !((at === after && q > 0) || isWordStart(name, at))) continue;
      const rest = from(q + 1, at + 1);
      if (rest) return [at, ...rest];
    }
    failed.add(key);
    return undefined;
  }
  return from(0, 0);
}

/** From 0 (nothing in common) to 100 (the name itself). */
export function matchName(name: string, query: string): { score: number; marks: number[] } | undefined {
  // Folding can change the length of a few letters ("ß"); then positions would lie, so those names match as they are.
  const lower = fold(name);
  const folded = lower.length === name.length ? lower : name.toLowerCase();
  const wanted = fold(query);
  if (wanted === '') return undefined;
  if (name === query) return { score: 100, marks: range(0, name.length) };
  if (folded === wanted) return { score: 96, marks: range(0, name.length) };
  // The more of the name the query covers, the better: up to 8 points.
  const cover = (8 * wanted.length) / folded.length;
  if (folded.startsWith(wanted)) return { score: 80 + cover, marks: range(0, wanted.length) };
  let inside = -1;
  for (let at = folded.indexOf(wanted); at >= 0; at = folded.indexOf(wanted, at + 1)) {
    if (isWordStart(name, at)) return { score: 66 + cover, marks: range(at, wanted.length) };
    if (inside < 0) inside = at;
  }
  if (wanted.length >= 2) {
    const marks = hump(name, folded, wanted.replace(/[_\s]/g, ''));
    if (marks) return { score: (marks[0] === 0 ? 52 : 40) + cover, marks };
  }
  if (inside >= 0 && wanted.length >= 3) return { score: 36 + cover, marks: range(inside, wanted.length) };
  return undefined;
}

/** How well the first words of the query match what goes before the name, in order. */
function matchScope(scope: string, words: string[]): number | undefined {
  const parts = scope.split(/::|\//);
  let total = 0;
  let next = 0;
  for (const word of words) {
    let best: number | undefined;
    while (next < parts.length && best === undefined) best = matchName(parts[next++]!, word)?.score;
    if (best === undefined) return undefined;
    total += best;
  }
  return total / words.length;
}

export function search(symbols: SymbolInfo[], query: string, limit: number): Hit[] {
  const whole = query.trim();
  // "Store.lookup(" and "store->lookup" are also what people paste.
  const words = whole.replace(/\(.*$/, '').split(/::|->|[\s./#]+/).filter(Boolean);
  const last = words.at(-1);
  if (!last) return [];
  const scopeWords = words.slice(0, -1);

  const hits = new Map<string, Hit>();
  for (const symbol of symbols) {
    // The whole query first, because names have dots and spaces too: "ring_buffer.hpp", "Getting started".
    let match = matchName(symbol.name, whole);
    if (scopeWords.length > 0) {
      const own = matchName(symbol.name, last);
      const around = own && matchScope(symbol.scope, scopeWords);
      const both = own && around !== undefined ? own.score * 0.8 + around * 0.2 : 0;
      if (own && both > (match?.score ?? 0)) match = { score: both, marks: own.marks };
    }
    if (!match) continue;
    const depth = symbol.scope === '' ? 0 : symbol.scope.split(/::|\//).length;
    const score = match.score + (weight[symbol.kind] ?? 3) - Math.min(depth, 4) * 0.5;
    const key = `${symbol.kind} ${symbol.scope} ${symbol.name}`;
    const known = hits.get(key);
    if (known) known.same += 1;
    else hits.set(key, { ...symbol, score, marks: match.marks, same: 1 });
  }
  return [...hits.values()]
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.scope < b.scope ? -1 : 1))
    .slice(0, limit);
}
