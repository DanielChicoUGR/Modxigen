/** Input that is hard to name, to place or to read. */
import { beforeAll, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { signature } from '../../src/doxygen/members';
import { readableName, readableType } from '../../src/doxygen/names';
import { plain } from '../../src/doxygen/prose';
import { parseXml } from '../../src/doxygen/xml';
import type { Compound, Member } from '../../src/model/types';
import { readProject, type Project } from './doxygen';
import { invariants, membersOf } from './invariants';

let edge: Project;
beforeAll(async () => {
  edge = await readProject('edge', join(import.meta.dir, 'edge/docs'));
});

const pages = (): Set<string> => new Set(Object.values(edge.site.compounds).map((compound) => compound.url));
const member = (url: string): Member =>
  Object.values(edge.site.compounds).flatMap(membersOf).find((item) => item.url === url)!;
const page = (url: string): Compound => Object.values(edge.site.compounds).find((compound) => compound.url === url)!;

describe('difficult input', () => {
  test('the language of the texts follows OUTPUT_LANGUAGE', () => {
    expect(edge.site.project).toMatchObject({ name: 'Edge & <cases>', lang: 'es' });
    expect(edge.site.home).toBeUndefined();
  });

  test('paths start at the project, though the Doxyfile is in another folder', () => {
    expect(Object.values(edge.site.sources).map((source) => source.path).sort()).toEqual([
      'src/Draws.h', 'src/Gauge.cs', 'src/Order.java', 'src/Service.cs', 'src/Zoo.java', 'src/declarators.hpp', 'src/guide/start.md',
      'src/guide/sub/set up.md', 'src/legacy.c', 'src/names.hpp', 'src/page.cpp', 'src/tool.py', 'src/widget.h',
    ]);
    expect(member('/files/src/legacy.c/#bump').location!.file).toBe('src/legacy.c');
    expect(JSON.stringify(edge.site)).not.toContain(import.meta.dir);
  });

  test('names that differ only in case, or not at all, have their own url', () => {
    for (const url of [
      '/api/Foo/', '/api/foo-namespace/', '/api/Foo/foo/', '/api/foo-namespace/Bar/', '/api/Box/', '/api/Box-T-ptr-1/', '/api/Box-T-ref-1/',
      '/api/anonymous-names.hpp/', '/api/anonymous-names.hpp/Secret/',
    ]) expect(pages()).toContain(url);
  });

  test('members have short and readable anchors', () => {
    const foo = Object.values(edge.site.compounds).find((compound) => compound.url === '/api/Foo/')!;
    expect(membersOf(foo).map((item) => item.anchor)).toEqual([
      'run', 'Run', 'operator-eq', 'operator-ne', 'operator-lt', 'operator-shl', 'operator-call', 'operator-const-char', 'destructor',
      'operator-assign', 'overloaded', 'overloaded-2', 'callback', 'table', 'flag',
    ]);
  });

  test('declarators around the name are kept', () => {
    expect(member('/api/Foo/#callback')).toMatchObject({ type: [{ t: 'text', v: 'void(*' }], suffix: ')(int code)' });
    expect(member('/api/Foo/#table').suffix).toBe('[4][2]');
    expect(member('/api/Foo/#flag').suffix).toBe(': 3');
    expect(member('/api/Foo/#operator-assign')).toMatchObject({ suffix: '& noexcept', modifiers: ['= default'] });
    expect(member('/api/Wide/#twice')).toMatchObject({ type: [{ t: 'text', v: 'T' }], suffix: 'const requires(sizeof(T)<16)' });
  });

  test('names go in the middle of a type, with what Doxygen leaves out', () => {
    const written = member('/api/Hooks/#add').params.map(({ type, name, after = [] }) => `${plain(type)}|${name}|${plain(after)}`);
    expect(written).toEqual([
      'void(*|done|)(int code, const char *text)', 'int(&|slots|)[4]', 'int(*const *|table|)[2]', 'T(Hooks::*|read|)() const',
    ]);
    expect(member('/api/Hooks/#Hooks').suffix).toBe('noexcept(noexcept(T(other.value)))');
    expect(member('/api/Hooks/#Foo')).toMatchObject({ kind: 'friend', params: [] });
    expect(member('/files/src/declarators.hpp/#previous').suffix).toBe('(int signal, void(*next)(int))');
    expect(plain(member('/files/src/declarators.hpp/#kArea').initializer!)).toBe('= 4 * 5 & 0xFF');
    expect(plain(member('/files/src/declarators.hpp/#SALT').initializer!)).toBe('"salt & pepper * 2"');
  });

  test('Doxygen 1.18 writes pointers to functions and types without a name in another way', () => {
    const read = (xml: string) => signature(parseXml(`<memberdef kind="variable">${xml}</memberdef>`), () => undefined);
    expect(read('<type>void(*const)</type><argsstring>(int) noexcept</argsstring>')).toMatchObject({ type: [{ v: 'void(*const' }], suffix: ')(int) noexcept' });
    expect(read('<type>int(*)(char *)</type><argsstring>(char c)</argsstring>')).toMatchObject({ type: [{ v: 'int(*)(char *)' }], suffix: '(char c)' });
    expect(readableName('Outer::[struct].sides', '::', 'anonymous').full).toBe('Outer::(anonymous: sides)');
    expect(readableName('Outer::[union].sides.__unnamed0__', '::', 'anonymous').full).toBe('Outer::(anonymous)');
    expect(readableType('struct Outer::@12::@34')).toBe('struct {…}');
  });

  test('related functions are not friends, and count once', () => {
    for (const [url, name] of [['/api/Outer/', 'reset'], ['/api/Tiny/', 'inspect']] as const) {
      expect(page(url).sections.find((section) => section.kind === 'related')!.members.map((item) => item.name)).toEqual([name]);
    }
    expect(membersOf(page('/api/foo-namespace/')).filter((item) => item.name === 'inspect')).toHaveLength(1);
    const { defines } = Object.values(edge.site.sources).find((source) => source.path === 'src/declarators.hpp')!;
    expect(defines.filter(({ id }) => edge.site.names[id]!.endsWith('inspect'))).toHaveLength(1);
  });

  test('definitions are on their line, also after a string of several', () => {
    const source = Object.values(edge.site.sources).find((item) => item.path === 'src/page.cpp')!;
    const line = (n: number): string => source.lines.find((item) => item.n === n)!.spans.map((span) => span.s).join('');
    expect(source.defines.map(({ line: n }) => line(n))).toEqual([
      'const char* head() {', 'const char* body(int n) { return tail(n) + R"x(', 'const char* tail(int) { return ""; }',
      'const char* tail(double) { return ""; }',
    ]);
  });

  test('a line can define several things', () => {
    const { defines } = Object.values(edge.site.sources).find((source) => source.path === 'src/declarators.hpp')!;
    const { line } = defines.find(({ id }) => id === page('/api/Tiny/').id)!;
    expect(defines.filter((item) => item.line === line).map(({ id }) => edge.site.names[id])).toEqual(['Tiny', 'Tiny::size']);
  });

  test('a name of any length has a folder that can be written', () => {
    const tables = Array.from(pages()).filter((url) => url.startsWith('/api/Table'));
    expect(tables).toHaveLength(2);
    expect(tables.every((url) => url.split('/').every((part) => Buffer.byteLength(part) <= 120))).toBe(true);
  });

  test('titles have no tags, and links between guides lead to the section', () => {
    const start = page('/guide/start/');
    expect(start.title).toBe('Start & run now');
    const setUp = page('/guide/set-up/');
    const links = JSON.stringify(start.doc.body).match(/"(?:id|href)":"[^"]*"/g)!.map((found) => JSON.parse(`{${found}}`));
    expect(links.map(({ id, href }) => href ?? edge.site.urls[id])).toEqual([
      `${setUp.url}#second-steps`, `${setUp.url}#named`, setUp.url, `tests/reader/edge/docs/my%20file.txt`,
    ]);
  });

  test('constraints of a class are in the model', () => {
    const wide = Object.values(edge.site.compounds).find((compound) => compound.url === '/api/Wide/')!;
    expect(wide.requires).toEqual([{ t: 'text', v: '(sizeof(T) > 1)' }]);
  });

  test('things without a name get a word, not a number', () => {
    expect(JSON.stringify([edge.site.compounds, edge.site.names])).not.toMatch(/@\d{5}/);
    expect(member('/api/Outer/#enum').name).toBe('(anónimo)');
    expect(edge.site.names[member('/api/Outer/#enum').enumValues[0]!.id]).toBe('Outer::kFirst');
    expect(member('/api/Outer/#sides').type).toEqual([{ t: 'text', v: 'struct {…}' }]);
  });

  test('other languages', () => {
    expect(member('/api/tool/Reader/#read')).toMatchObject({
      qualified: 'tool.Reader.read', type: [{ t: 'text', v: 'list' }], doc: { throws: [{ name: 'OSError' }] },
    });
    expect(member('/api/tool/Reader/#read').params.map((param) => param.name)).toEqual(['self', 'path', 'limit']);
    expect(member('/api/animals/big/Zoo/#feed')).toMatchObject({ suffix: 'throws IllegalStateException', type: [{ t: 'text', v: 'void' }] });
    expect(member('/api/Shop/Core/Service/#Price')).toMatchObject({ kind: 'property', modifiers: ['get', 'private set'] });
    expect(member('/api/Shop/Core/Service/#Sold').kind).toBe('event');
    expect(member('/api/Widget/#changed').kind).toBe('signal');
    expect(member('/api/Widget/#text').modifiers).toEqual(['read text', 'write setText']);
    expect(member('/files/src/legacy.c/#counter').modifiers).toEqual(['static']);
    expect(member('/api/animals/big/Order/#MAX').modifiers).toEqual(['static', 'final']);
    expect(plain(page('/api/animals/big/Order/').template![0]!.type)).toBe('T extends Comparable<T>');
    expect(Object.values(edge.site.compounds).map(({ title }) => title)).toEqual(expect.arrayContaining(['Gauge<T>', 'Draws']));
  });

  test('requirements link to what verifies them', () => {
    const list = Object.values(edge.site.compounds).find((compound) => compound.id === 'requirements')!;
    expect(list.title).toBe('Requisitos');
    expect(JSON.stringify(list.doc.body)).toContain(member('/files/src/names.hpp/#check_names').id);
    expect(member('/files/src/names.hpp/#check_names').doc.other[0]!.title).toEqual([{ t: 'text', v: 'Verifica' }]);
  });

  test('two headings with the same text have different ids', () => {
    const page = Object.values(edge.site.compounds).find((compound) => compound.url === '/guide/case-page/')!;
    expect(page.outline.map((item) => item.id)).toEqual(['case-section', 'case_section2', 'an-html-heading']);
  });

  invariants(() => edge);
});
