import { describe, expect, test } from 'bun:test';
import type { AnyKind } from '../../lib/i18n';
import { matchName, search, type SymbolInfo } from './match';

const symbol = (kind: AnyKind, whole: string, separator = '::'): SymbolInfo => {
  const parts = whole.split(separator);
  return { kind, name: parts.pop()!, scope: parts.join(separator), url: `/${whole}/`, brief: '' };
};
const symbols = [
  symbol('class', 'tempo::RingBuffer'),
  symbol('constructor', 'tempo::RingBuffer::RingBuffer'),
  symbol('function', 'tempo::RingBuffer::push'),
  symbol('function', 'tempo::RingBuffer::push'),
  symbol('variable', 'tempo::Entry::pushed_at'),
  symbol('function', 'tempo::Scheduler::run_for'),
  symbol('function', 'tempo::Scheduler::run_until'),
  symbol('class', 'tempo::Scheduler'),
  symbol('class', 'tempo::SchedulerBase'),
  symbol('file', 'include/tempo/ring_buffer.hpp', '/'),
  symbol('file', 'src/scheduler.cpp', '/'),
  symbol('page', 'Getting started'),
  symbol('page', 'Configuración'),
];
const names = (query: string) => search(symbols, query, 20).map((hit) => (hit.scope ? `${hit.scope}|${hit.name}` : hit.name));

describe('names', () => {
  test.each([
    ['RingBuffer', 'rb', [0, 4]],
    ['RingBuffer', 'ringbuf', [0, 1, 2, 3, 4, 5, 6]],
    ['run_for', 'rf', [0, 4]],
    ['run_for', 'runfor', [0, 1, 2, 4, 5, 6]],
    ['HTTPServer', 'https', [0, 1, 2, 3, 4]],
    ['Configuración', 'configuracion', Array.from({ length: 13 }, (_, i) => i)],
  ])('%s is found by "%s"', (name, query, marks) => {
    expect(matchName(name, query)?.marks).toEqual(marks);
  });

  test('letters in the middle of words are not a match', () => {
    expect(matchName('RingBuffer', 'igf')).toBeUndefined();
    expect(matchName('scheduler', 'slr')).toBeUndefined();
  });

  test('an exact name beats a prefix, a prefix beats a later word, a later word beats initials', () => {
    const score = (name: string) => matchName(name, 'run')!.score;
    expect(score('run')).toBeGreaterThan(score('run_for'));
    expect(score('run_for')).toBeGreaterThan(score('dry_run'));
    expect(score('dry_run')).toBeGreaterThan(matchName('raw_user_name', 'run')!.score);
  });
});

describe('search', () => {
  test('the class comes before its constructor and its file', () => {
    expect(names('ringbuffer').slice(0, 2)).toEqual(['tempo|RingBuffer', 'tempo::RingBuffer|RingBuffer']);
    expect(names('scheduler')[0]).toBe('tempo|Scheduler');
  });

  test('overloads are one result', () => {
    expect(search(symbols, 'push', 20).find((hit) => hit.name === 'push')?.same).toBe(2);
  });

  test.each(['RingBuffer::push', 'ringbuffer push', 'tempo ring push', 'ring.push', 'RingBuffer->push('])('"%s" finds the member', (query) => {
    expect(names(query)[0]).toBe('tempo::RingBuffer|push');
  });

  test('scopes have to match', () => {
    expect(names('Scheduler::push')).toEqual([]);
  });

  test('files are found by name and by path', () => {
    expect(names('ring_buffer.hpp')[0]).toBe('include/tempo|ring_buffer.hpp');
    expect(names('src/scheduler')[0]).toBe('src|scheduler.cpp');
  });

  test('titles with spaces and accents', () => {
    expect(names('getting started')[0]).toBe('Getting started');
    expect(names('configuracion')[0]).toBe('Configuración');
  });

  test('nothing for an empty query or for punctuation', () => {
    expect(names('  ')).toEqual([]);
    expect(names('::')).toEqual([]);
  });
});
