import { expect, test } from 'bun:test';
import type { CodeLine } from '../../model/types';
import { docParts } from './doc-comments';

/** Comments go between « and », as Doxygen marks them. */
const lines = (text: string): CodeLine[] => text.split('\n').map((line) => ({
  spans: line.split(/(«.*?»)/).filter(Boolean).map((part) => (part.startsWith('«') ? { s: part.slice(1, -1), k: 'comment' } : { s: part })),
}));
const parts = (text: string) => docParts(lines(text)).map((part) => part ?? '-').join(' ');

test('blocks last until they close, blank lines included', () => {
  expect(parts('«/**»\n« * Text»\n\n« */»\nint a;')).toBe('whole whole whole whole -');
  expect(parts('«/*! One line. */»\nint a;')).toBe('whole -');
  expect(parts('«"""Text.»\n«more»\n«"""»\ndef f():')).toBe('whole whole whole -');
});

test('comments that are not documentation stay', () => {
  expect(parts('«// why»\n«/* why »\n«still why */»\n«//////////»\n«/***** Title *****/»\n«/**/»')).toBe('- - - - - -');
});

test('documentation after code is only a part of the line', () => {
  expect(parts('int a;  «///< Text.»\nint b;  «/**< Text»\n«    more */»\nint c;')).toBe('tail tail whole -');
});

test('a string that looks like documentation is code', () => {
  expect(parts('puts("/// no");')).toBe('-');
});
