/** Input that is hard to name, to place or to read. */
import { beforeAll, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import type { Member } from '../../src/model/types';
import { readProject, type Project } from './doxygen';
import { invariants, membersOf } from './invariants';

let edge: Project;
beforeAll(async () => {
  edge = await readProject('edge', join(import.meta.dir, 'edge/docs'));
});

const pages = (): Set<string> => new Set(Object.values(edge.site.compounds).map((compound) => compound.url));
const member = (url: string): Member =>
  Object.values(edge.site.compounds).flatMap(membersOf).find((item) => item.url === url)!;

describe('difficult input', () => {
  test('the language of the texts follows OUTPUT_LANGUAGE', () => {
    expect(edge.site.project).toMatchObject({ name: 'Edge & <cases>', lang: 'es' });
    expect(edge.site.home).toBeUndefined();
  });

  test('paths start at the project, though the Doxyfile is in another folder', () => {
    expect(Object.values(edge.site.sources).map((source) => source.path).sort()).toEqual([
      'src/Service.cs', 'src/Zoo.java', 'src/legacy.c', 'src/names.hpp', 'src/tool.py', 'src/widget.h',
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
