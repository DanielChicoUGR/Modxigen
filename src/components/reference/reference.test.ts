import { beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Doc, Inline, Member, Site } from '../../model/types';

const WORK = resolve(import.meta.dir, '../../../.work/reference');
const text = (v: string): Inline => ({ t: 'text', v });
const doc: Doc = {
  brief: [], body: [], tparams: [], params: [], returns: [], retvals: [], throws: [], pre: [], post: [], invariant: [],
  see: [], since: [], other: [],
};
const model: Site = {
  project: { name: 'Demo', number: '', brief: '', lang: 'en' }, compounds: {}, sources: {},
  urls: { store: '/api/cache/Store/', find: '/api/cache/Store/#find' }, names: { store: 'cache::Store', find: 'cache::Store::find' },
  roots: { classes: [], namespaces: [], dirs: [], files: [], groups: [], pages: [], concepts: [], examples: [] },
  stats: { files: 0, lines: 0, types: 0, functions: 0 }, generator: { doxygen: '', modxigen: '' },
};
const member = (part: Partial<Member>): Member => ({
  id: 'm', kind: 'function', name: 'f', qualified: 'cache::f', url: '', anchor: 'f', owner: 'none', doc, type: [], params: [], suffix: '',
  modifiers: [], access: 'public', enumValues: [], reimplements: [], reimplementedBy: [], references: [], referencedBy: [], ...part,
});

let signature: typeof import('./signature');
let html: typeof import('../rich/html');
let graphviz: typeof import('../../lib/graphviz');
// The model is read when the module loads, so the file has to be there before.
beforeAll(async () => {
  mkdirSync(WORK, { recursive: true });
  writeFileSync(join(WORK, 'site.json'), JSON.stringify(model));
  process.env.MODXIGEN_DATA = join(WORK, 'site.json');
  [signature, html, graphviz] = await Promise.all([import('./signature'), import('../rich/html'), import('../../lib/graphviz')]);
});

const plain = (lines: string[]): string[] =>
  lines.map((line) => line.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));

describe('declarations', () => {
  const lines = (part: Partial<Member>) => plain(signature.memberSignature(member(part)));

  test('a short function stays on one line', () => {
    expect(lines({
      name: 'find', type: [text('const T &')], suffix: 'const noexcept', modifiers: ['nodiscard', 'inline'],
      params: [{ type: [text('std::size_t')], name: 'index', default: [text('0')] }],
    })).toEqual(['[[nodiscard]] const T& find(std::size_t index = 0) const noexcept']);
  });

  test('a long one has a line per parameter', () => {
    const params = ['first', 'second', 'third'].map((name) => ({ type: [text('std::chrono::steady_clock::duration')], name }));
    expect(lines({ name: 'wait', type: [text('void')], params, modifiers: ['= default'] })).toEqual([
      'void wait(', '    std::chrono::steady_clock::duration first,', '    std::chrono::steady_clock::duration second,',
      '    std::chrono::steady_clock::duration third', ') = default',
    ]);
  });

  test('names go inside function pointers and before arrays', () => {
    expect(lines({ kind: 'variable', name: 'hook', type: [text('void(*')], suffix: ')(int)' })).toEqual(['void(*hook)(int)']);
    expect(lines({ kind: 'variable', name: 'table', type: [text('int')], suffix: '[4]' })).toEqual(['int table[4]']);
    expect(lines({ kind: 'typedef', name: 'Hook', type: [text('void(*')], suffix: ')(int)' })).toEqual(['typedef void(*Hook)(int)']);
    expect(lines({ kind: 'typedef', name: 'Id', type: [text('unsigned')] })).toEqual(['using Id = unsigned']);
  });

  test('a pointer to a function has its name inside, as a parameter and as a result', () => {
    const done = { type: [text('void(*')], name: 'done', after: [text(')(int)')] };
    expect(lines({ name: 'wait', type: [text('void')], params: [done] })).toEqual(['void wait(void(*done)(int))']);
    expect(lines({ kind: 'variable', name: 'previous', type: [text('void(*)(int)')], suffix: '(int signal)' })).toEqual(['void(*previous(int signal))(int)']);
  });

  test('blanks go away in types and stay in values', () => {
    expect(lines({ name: 'f', type: [text('std::enable_if_t<A && B, T *const &>')] })).toEqual(['std::enable_if_t<A && B, T*const&> f()']);
    expect(lines({ kind: 'variable', name: 'kSalt', type: [text('const char *')], initializer: [text('= "salt & pepper" + 2 * 3')] }))
      .toEqual(['const char* kSalt = "salt & pepper" + 2 * 3']);
  });

  test('a class that is a friend has no arguments', () => {
    expect(lines({ kind: 'friend', name: 'Store', type: [text('class')] })).toEqual(['friend class Store']);
    expect(lines({ kind: 'friend', name: 'swap', type: [text('void')] })).toEqual(['friend void swap()']);
  });

  test('macros, enumerations and properties are written their own way', () => {
    expect(lines({ kind: 'define', name: 'MAX', params: [{ type: [], name: 'a' }, { type: [], name: 'b' }] })).toEqual(['#define MAX(a, b)']);
    expect(lines({ kind: 'enum', name: 'Mode', type: [text('char')], strong: true })).toEqual(['enum class Mode : char']);
    expect(lines({ kind: 'property', name: 'Price', type: [text('int')], modifiers: ['get', 'private set'] })).toEqual(['int Price { get; private set; }']);
  });

  test('types link to their page', () => {
    const [line] = signature.memberSignature(member({ type: [{ t: 'ref', id: 'store', c: [text('Store')] }, text(' *')] }));
    expect(line).toContain('<a href="/api/cache/Store/">Store</a>*');
  });
});

describe('inline text', () => {
  test('keeps every blank and escapes what is not markup', () => {
    expect(html.inlineHtml([text('a < b, '), { t: 'code', c: [text('x & y')] }, text('.')])).toBe('a &lt; b, <code>x &amp; y</code>.');
  });

  test('never puts a link inside another', () => {
    const inner: Inline = { t: 'ref', id: 'store', c: [text('Store')] };
    expect(html.inlineHtml([{ t: 'link', href: 'https://example.org', c: [inner] }]).match(/<a /g)).toHaveLength(1);
    expect(html.inlineHtml([inner], { links: false })).not.toContain('<a');
  });

  test('a file outside the docs is not a broken link', () => {
    expect(html.inlineHtml([{ t: 'link', href: 'scripts/run.sh', c: [text('run')] }])).toBe('run');
    expect(html.inlineHtml([{ t: 'link', href: 'https://', c: [text('https://')] }])).toBe('https://');
  });
});

describe('diagrams', () => {
  const chain = (n: number) => ({
    root: '0', nodes: Array.from({ length: n }, (_, i) => ({ key: String(i), label: `cache::N${i}`, id: 'store' })),
    edges: Array.from({ length: n - 1 }, (_, i) => ({ from: String(i), to: String(i + 1), relation: 'usage' })),
  });

  test('big graphs keep what is nearest to the root, and say how much that is', () => {
    const { shown, total, source } = graphviz.graphSource(chain(60), 'collaboration', 'cache');
    expect(total).toBe(60);
    expect(shown).toBe(32);
    expect(source).toContain('"N0"');
    expect(source).not.toContain('"N40"');
  });

  test('scopes in common are left out', () => {
    expect(graphviz.withoutScope('cache::Store::find', 'cache::Store')).toBe('find');
    expect(graphviz.withoutScope('cache::Other', 'cache::Store')).toBe('Other');
    expect(graphviz.withoutScope('cachet::Other', 'cache')).toBe('cachet::Other');
    expect(graphviz.withoutScope('shop.core.Item', 'shop.core')).toBe('Item');
    expect(graphviz.withoutScope('cache::(anonymous: a.cpp)::f', 'cache::(anonymous: a.cpp)')).toBe('f');
    expect(graphviz.withoutScope('f', '(anonymous: a.cpp)')).toBe('f');
    expect(graphviz.withoutScope('f', '')).toBe('f');
  });

  // Graphviz is in the container, not always where the tests run.
  test.skipIf(!Bun.which('dot'))('SVG has the colors of the site, links and names for the script', async () => {
    const drawing = await graphviz.drawDot(`digraph { a [URL="\\ref cache::Store"]; a:x -> b; c [style=filled fillcolor="#ffeeaa"]; d [style=radial fillcolor="red:blue"] }`);
    expect(drawing?.linked).toBe(true);
    expect(drawing?.svg).toContain('<a href="/api/cache/Store/">');
    expect(drawing?.svg).toContain('data-from="a" data-to="b"');
    expect(drawing?.svg).toContain('light-dark(#ffeeaa');
    expect(drawing?.svg).not.toMatch(/="black"|font-family|<title>|xlink/);
    const ids = Array.from(drawing!.svg.matchAll(/ id="([^"]+)"/g), (match) => match[1]!);
    expect(ids.every((id) => id.startsWith(graphviz.UID))).toBe(true);
    expect(drawing?.svg).toContain(`url(#${graphviz.UID}`);
  });

  test('a source with a mistake gives nothing', async () => {
    expect(await graphviz.drawDot('digraph { a -> ')).toBeUndefined();
  });
});
