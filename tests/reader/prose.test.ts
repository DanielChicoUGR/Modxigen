/** The whole vocabulary of compound.xsd, one element at a time. */
import { describe, expect, test } from 'bun:test';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { CHARACTERS } from '../../src/doxygen/characters';
import { Assets, Options, Paths } from '../../src/doxygen/files';
import { Prose } from '../../src/doxygen/prose';
import { wordsFor } from '../../src/doxygen/words';
import { parseXml } from '../../src/doxygen/xml';
import type { Block } from '../../src/model/types';

const nowhere = resolve(import.meta.dir, '../../.work/reader/prose');
const options = new Options(parseXml('<doxyfile/>'));
const prose = new Prose(
  {
    resolve: (id) => (id === 'known' ? 'known' : undefined),
    idOf: (el) => el.attrs.id ?? 'generated',
    file: (path) => (path === 'docs/a.md' ? 'known' : undefined),
    inRepository: (path, link) => posix.join(posix.dirname(path), link),
  },
  new Assets(options, nowhere, nowhere, nowhere),
  wordsFor('en'),
);
const read = (xml: string): Block[] => prose.blocks(parseXml(`<d>${xml}</d>`), { lang: 'cpp', file: 'docs/b.md' });
const para = (xml: string): Block[] => read(`<para>${xml}</para>`);

// The schema is the one of the Doxygen that is installed: a new version with new elements makes this fail.
const schema = async (): Promise<string> => {
  const out = join(nowhere, 'schema');
  Bun.spawnSync(['mkdir', '-p', out]);
  const run = Bun.spawnSync(['doxygen', '-'], { cwd: out, stdin: Buffer.from('GENERATE_XML=YES\nGENERATE_HTML=NO\nGENERATE_LATEX=NO\nQUIET=YES\nWARNINGS=NO') });
  if (!run.success) throw new Error(run.stderr.toString());
  return readFileSync(join(out, 'xml/compound.xsd'), 'utf8');
};

describe('prose', () => {
  test('every character element of the schema has its character', async () => {
    const names = Array.from((await schema()).matchAll(/name="(\w+)" type="docEmptyType"/g), (match) => match[1]!);
    expect(new Set(names).size).toBeGreaterThan(240);
    expect(names.filter((name) => !CHARACTERS.has(name) && !['linebreak', 'hruler'].includes(name))).toEqual([]);
    expect(CHARACTERS.get('nonbreakablespace')).toBe('\u00a0');
    expect(para('a<ndash/>b<para/>')).toEqual([{ t: 'para', c: [{ t: 'text', v: 'a–b¶' }] }]);
  });

  test('no element of the schema loses its text', async () => {
    const group = /<xsd:group name="docCmdGroup">([^]*?)<\/xsd:group>/.exec(await schema())![1]!;
    const names = Array.from(group.matchAll(/<xsd:element name="(\w+)" type="(?!docEmptyType)/g), (match) => match[1]!);
    const forPaper = ['manonly', 'rtfonly', 'latexonly', 'docbookonly', 'indexentry'];
    const inside: Record<string, string> = {
      programlisting: '<codeline><highlight class="normal">word</highlight></codeline>',
      orderedlist: '<listitem><para>word</para></listitem>',
      itemizedlist: '<listitem><para>word</para></listitem>',
      variablelist: '<varlistentry><term>word</term></varlistentry><listitem><para>x</para></listitem>',
      table: '<row><entry thead="no"><para>word</para></entry></row>',
      toclist: '<tocitem id="known">word</tocitem>',
      parameterlist: '<parameteritem><parameternamelist><parametername>word</parametername></parameternamelist></parameteritem>',
      xrefsect: '<xreftitle>word</xreftitle><xrefdescription><para>x</para></xrefdescription>',
    };
    const lost = names.filter((name) => !forPaper.includes(name) && name !== 'emoji' && name !== 'anchor')
      .filter((name) => !JSON.stringify(para(`<${name}>${inside[name] ?? 'word'}</${name}>`)).includes('word'));
    expect(names.length).toBeGreaterThan(50);
    expect(lost).toEqual([]);
  });

  test('an element from the future is shown as its content', () => {
    expect(para('a <hologram><bold>b</bold></hologram>')).toEqual([
      { t: 'para', c: [{ t: 'text', v: 'a ' }, { t: 'strong', c: [{ t: 'text', v: 'b' }] }] },
    ]);
  });

  test('blanks separate words and nothing else', () => {
    expect(para(' one\n<emphasis>two</emphasis> \n three<ref refid="gone" kindref="member">.four</ref> ')).toEqual([
      { t: 'para', c: [{ t: 'text', v: 'one ' }, { t: 'em', c: [{ t: 'text', v: 'two' }] }, { t: 'text', v: ' three.four' }] },
    ]);
  });

  test('a block inside inline markup comes out, and its neighbours keep the markup', () => {
    expect(para('<bold>a<hruler/>b</bold>')).toEqual([
      { t: 'para', c: [{ t: 'strong', c: [{ t: 'text', v: 'a' }] }] },
      { t: 'rule' },
      { t: 'para', c: [{ t: 'strong', c: [{ t: 'text', v: 'b' }] }] },
    ]);
  });

  test('links: relative ones start at the project, and never contain others', () => {
    expect(para('<ulink url="a.md">x</ulink>')).toEqual([{ t: 'para', c: [{ t: 'ref', id: 'known', c: [{ t: 'text', v: 'x' }] }] }]);
    expect(para('<ulink url="../LICENSE">x</ulink>')).toEqual([{ t: 'para', c: [{ t: 'link', href: 'LICENSE', c: [{ t: 'text', v: 'x' }] }] }]);
    expect(para('<ulink url="my%20file.txt#a%20b">x</ulink>')).toEqual([
      { t: 'para', c: [{ t: 'link', href: 'docs/my%20file.txt#a%20b', c: [{ t: 'text', v: 'x' }] }] },
    ]);
    expect(para('<ulink url="https://a.b/?c&amp;d"><ref refid="known">x</ref></ulink>')).toEqual([
      { t: 'para', c: [{ t: 'link', href: 'https://a.b/?c&d', c: [{ t: 'text', v: 'x' }] }] },
    ]);
  });

  test('without its file, an image is its description', () => {
    expect(para('<image type="html" name="gone.png" alt="A cat"></image>')).toEqual([{ t: 'para', c: [{ t: 'text', v: 'A cat' }] }]);
    expect(para('<image type="html" name="https://a.b/c.png" alt="A cat"></image>')).toEqual([
      { t: 'para', c: [{ t: 'image', src: 'https://a.b/c.png', alt: 'A cat' }] },
    ]);
  });

  test('only the images of the project are published, whatever a comment names', () => {
    const outside = join(nowhere, 'outside');
    const project = join(nowhere, 'project');
    rmSync(project, { recursive: true, force: true });
    for (const folder of [outside, join(project, 'xml')]) mkdirSync(folder, { recursive: true });
    for (const path of [join(outside, 'theirs.png'), join(project, 'my own.png'), join(project, '.env')]) writeFileSync(path, 'x');
    symlinkSync(join(outside, 'theirs.png'), join(project, 'link.png'));
    symlinkSync(join(project, '.env'), join(project, 'env.png'));
    const assets = new Assets(options, join(project, 'xml'), project, join(project, 'assets'));
    expect(assets.image('my own.png')).toBe(join(project, 'my own.png'));
    for (const name of ['.env', 'env.png', 'link.png', '../outside/theirs.png', join(outside, 'theirs.png')]) expect(assets.image(name)).toBeUndefined();
  });

  test('links to the repository use the real path, not the one that is shown', () => {
    const repository = join(nowhere, 'repository');
    for (const folder of ['.git', 'code/src']) mkdirSync(join(repository, folder), { recursive: true });
    writeFileSync(join(repository, 'code/src/a.cpp'), '');
    const stripped = new Paths(repository, ['src/a.cpp'], ['code']);
    const below = new Paths(join(repository, 'code'), ['src/a.cpp']);
    for (const paths of [stripped, below]) {
      expect(paths.inRepository('src/a.cpp')).toBe('code/src/a.cpp');
      expect(paths.inRepository('src/a.cpp', '../../README.md')).toBe('README.md');
      expect(paths.inRepository('src/a.cpp', '../../../other/README.md')).toBeUndefined();
    }
  });

  test('emoji and escaped characters', () => {
    expect(para('<emoji name=":tada:" unicode="&amp;#x1f389;"/> &lt;b&gt; &#233;')).toEqual([{ t: 'para', c: [{ t: 'text', v: '🎉 <b> é' }] }]);
  });
});
