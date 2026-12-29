/** What must be true of the model of any project. Used with the fixtures and, if there is one at hand, a real project. */
import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHARACTERS } from '../../src/doxygen/characters';
import { child, children, decode, elements, isEl, parseXml, textOf, type El, type Node } from '../../src/doxygen/xml';
import type { Block, Compound, Doc, Inline, Member } from '../../src/model/types';
import type { Project } from './doxygen';

// ---------- Text of the model ----------

const GENERATED_TITLES = /^(Satisfies|Verifies|Cumple|Verifica)$/;

const inlineText = (inlines: Inline[]): string => inlines.map((inline) => {
  switch (inline.t) {
    case 'text': return inline.v;
    case 'math': return ` ${inline.tex} `;
    case 'image': return ` ${inline.caption ?? ''} `;
    case 'br': return ' ';
    case 'anchor': return '';
    default: return inlineText(inline.c);
  }
}).join('');

const blockText = (blocks: Block[]): string => blocks.map((block) => {
  switch (block.t) {
    case 'para': case 'heading': return inlineText(block.c);
    case 'list': return block.items.map((item) => blockText(item.body)).join(' ');
    case 'terms': return block.items.map((item) => `${inlineText(item.term)} ${blockText(item.body)}`).join(' ');
    case 'table': return `${inlineText(block.caption ?? [])} ${block.rows.flat().map((cell) => blockText(cell.body)).join(' ')}`;
    case 'codeblock': return block.lines.map((line) => line.spans.map((span) => span.s).join('')).join('\n');
    case 'diagram': return `${block.caption ?? ''} ${block.source.replace(/^@(start|end)\w+$/gm, '')}`;
    case 'note': return `${inlineText(block.title ?? [])} ${blockText(block.body)}`;
    case 'quote': return blockText(block.body);
    case 'details': return `${inlineText(block.summary)} ${blockText(block.body)}`;
    case 'html': return block.html;
    case 'rule': return '';
  }
}).join('\n');

function docText(doc: Doc): string {
  const named = [...doc.tparams, ...doc.params, ...doc.retvals, ...doc.throws]
    .map((item) => `${item.name.replaceAll(', ', ' ')} ${inlineText(item.type ?? [])} ${blockText(item.body)}`);
  const other = doc.other.filter((item) => !GENERATED_TITLES.test(inlineText(item.title)))
    // The titles of these are written by the reader, not by the author.
    .map((item) => `${/^(Autor(es)?|Authors?|Versi[oó]n|Fecha|Date|Copyright)$/.test(inlineText(item.title)) ? '' : inlineText(item.title)} ${blockText(item.body)}`);
  return [
    inlineText(doc.brief), blockText(doc.body), ...named, blockText(doc.returns), ...doc.pre.map(blockText), ...doc.post.map(blockText),
    ...doc.invariant.map(blockText), ...doc.see.map(blockText), blockText(doc.since), ...other,
  ].join('\n');
}

// ---------- Text of the XML, read in the simplest possible way ----------

const INLINE = new Set([
  'ref', 'ulink', 'bold', 's', 'strike', 'underline', 'emphasis', 'computeroutput', 'subscript', 'superscript', 'small', 'cite',
  'del', 'ins', 'highlight', 'sp', 'anchor', 'emoji', 'javadocliteral', 'javadoccode',
]);
const INVISIBLE = new Set(['latexonly', 'manonly', 'rtfonly', 'docbookonly', 'indexentry']);

function xmlText(el: El, xmlDir: string): string {
  const walk = (node: Node): string => {
    if (!isEl(node)) return node;
    const { name, attrs } = node;
    if (!node.kids.length && name === 'para') return '¶';
    if (!node.kids.length && CHARACTERS.has(name)) return CHARACTERS.get(name)!;
    if (name === 'sp') return textOf(node);
    if (name === 'emoji') return decode(attrs.unicode ?? '');
    if (INVISIBLE.has(name) || (name === 'image' && attrs.type !== 'html')) return ' ';
    if (name === 'xreftitle') return ' ';
    if (name === 'formula') {
      return ` ${textOf(node).trim().replace(/^\$|\$$|^\\[[(]|\\[\])]$/g, '').replace(/eqnarray\*?\}/g, 'array}').replace('{array}', '{array}{rcl}')} `;
    }
    const inside = node.kids.map(walk).join('');
    const file = /^(dot|msc|plantuml|mermaid)file$/.test(name) ? join(xmlDir, attrs.name ?? '') : '';
    const extra = `${attrs.caption ?? ''} ${file && existsSync(file) ? readFileSync(file, 'utf8') : ''}`;
    // Empty paragraphs of a list or a section are not a character: only the ones between words are.
    return INLINE.has(name) ? inside : ` ${inside} ${extra} `;
  };
  const block = (node: El): string => node.kids.map((kid) => (isEl(kid) && kid.name === 'para' && !kid.kids.length ? ' ' : walk(kid))).join('');
  // Containers whose empty paragraphs are only layout.
  const visit = (node: El): El => ({ ...node, kids: node.kids
    .filter((kid) => !(isEl(kid) && kid.name === 'para' && !kid.kids.length && node.name !== 'para'))
    .map((kid) => (isEl(kid) ? visit(kid) : kid)) });
  return block(visit(el));
}

const words = (text: string): string[] => text.split(/[\s\u200b]+/).filter(Boolean).sort();

const DESCRIPTIONS = ['briefdescription', 'detaileddescription', 'inbodydescription'];

/** Titles of \xrefitem are shown only for the lists that the site does not know. */
const customTitles = (el: El): string => {
  const found: string[] = [];
  const walk = (node: El): void => {
    if (node.name === 'xrefsect' && !/^(todo|bug|test|deprecated)_/.test(node.attrs.id ?? '')) found.push(textOf(child(node, 'xreftitle')));
    elements(node).forEach(walk);
  };
  walk(el);
  return found.join(' ');
};

const describedText = (el: El, xmlDir: string): string =>
  DESCRIPTIONS.flatMap((name) => children(el, name)).map((part) => `${xmlText(part, xmlDir)} ${customTitles(part)}`).join(' ');

// ---------- Walking the model ----------

export const membersOf = (compound: Compound): Member[] => compound.sections.flatMap((section) => section.members);

/** Members listed by the compound that documents them. */
export const ownMembers = (compound: Compound): Member[] => {
  const seen = new Set<string>();
  return membersOf(compound).filter((member) => member.owner === compound.id && !seen.has(member.id) && seen.add(member.id));
};

/** Every object with a `t`, a `ref` or an id that the pages use as a link. */
function walk(value: unknown, visit: (object: Record<string, unknown>) => void): void {
  if (Array.isArray(value)) value.forEach((item) => walk(item, visit));
  else if (value && typeof value === 'object') {
    visit(value as Record<string, unknown>);
    Object.values(value).forEach((item) => walk(item, visit));
  }
}

function pageIds(compound: Compound): string[] {
  const ids = ownMembers(compound).flatMap((member) => [member.anchor, ...member.enumValues.map((value) => value.anchor)]);
  const collect = (value: unknown): void => walk(value, (object) => {
    if ((object.t === 'heading' || object.t === 'anchor') && typeof object.id === 'string') ids.push(object.id);
  });
  collect(compound.doc);
  compound.sections.forEach((section) => collect(section.description));
  ownMembers(compound).forEach((member) => collect([member.doc, member.enumValues]));
  return ids;
}

const duplicates = (values: string[]): string[] => values.filter((value, i) => values.indexOf(value) !== i);

// ---------- The invariants ----------

export function invariants(project: () => Project): void {
  test('every reference leads somewhere', () => {
    const { site } = project();
    const missing = new Set<string>();
    const check = (id: unknown): void => {
      if (typeof id === 'string' && !(id in site.urls)) missing.add(id);
    };
    walk([site.compounds, site.sources], (object) => {
      if (object.t === 'ref') check(object.id);
      check(object.ref);
      for (const list of ['reimplements', 'reimplementedBy', 'references', 'referencedBy', 'bases', 'derived', 'includes', 'includedBy', 'nodes']) {
        const items = object[list];
        if (Array.isArray(items)) items.forEach((item) => check(typeof item === 'string' ? item : item.id));
      }
    });
    for (const source of Object.values(site.sources)) source.defines.forEach(({ id }) => check(id));
    for (const compound of Object.values(site.compounds)) Object.values(compound.inner).flat().forEach((id) => {
      if (!(id in site.compounds)) missing.add(id);
    });
    Object.values(site.roots).flat().forEach((id) => {
      if (!(id in site.compounds)) missing.add(id);
    });
    expect(Array.from(missing)).toEqual([]);
    expect(Object.keys(site.urls).filter((id) => !site.names[id])).toEqual([]);
  });

  test('every url leads to an element of its page', () => {
    const { site } = project();
    const byUrl = new Map(Object.values(site.compounds).map((compound) => [compound.url, new Set(pageIds(compound))]));
    const lost = Object.values(site.urls).filter((url) => {
      const [page = '', anchor] = url.split('#');
      return !byUrl.has(page) || (anchor !== undefined && !byUrl.get(page)!.has(anchor));
    });
    expect(lost).toEqual([]);
  });

  test('urls are unique, even without case', () => {
    const { site } = project();
    const pages = [...Object.values(site.compounds), ...Object.values(site.sources)].map((page) => page.url);
    expect(duplicates(pages.map((url) => url.toLowerCase()))).toEqual([]);
    expect(duplicates(Object.values(site.urls))).toEqual([]);
    expect(pages.filter((url) => !/^\/([\p{L}\p{N}_.-]+\/)*$/u.test(url))).toEqual([]);
  });

  test('ids are unique in each page', () => {
    const { site } = project();
    const repeated = Object.values(site.compounds).flatMap((compound) => duplicates(pageIds(compound)).map((id) => `${compound.url}#${id}`));
    expect(repeated).toEqual([]);
  });

  test('every member of index.xml is in the model', () => {
    const { site, xmlDir } = project();
    const known = new Set<string>();
    for (const compound of Object.values(site.compounds)) {
      for (const member of membersOf(compound)) {
        known.add(member.id);
        member.enumValues.forEach((value) => known.add(value.id));
      }
    }
    const listed = children(parseXml(readFileSync(join(xmlDir, 'index.xml'), 'utf8')), 'compound')
      .flatMap((compound) => children(compound, 'member').map((member) => member.attrs.refid!));
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter((id) => !known.has(id))).toEqual([]);
  });

  test('no word of the documentation is lost', () => {
    const { site, xmlDir } = project();
    const model = new Map<string, Doc>();
    for (const compound of Object.values(site.compounds)) {
      for (const member of membersOf(compound)) {
        model.set(member.id, member.doc);
        member.enumValues.forEach((value) => model.set(value.id, value.doc));
      }
    }
    let compared = 0;
    const compare = (id: string, doc: Doc, xml: string): void => {
      compared++;
      expect({ id, words: words(docText(doc)) }).toEqual({ id, words: words(xml) });
    };
    for (const compound of Object.values(site.compounds)) {
      if (compound.id === 'requirements') continue;
      const def = children(parseXml(readFileSync(join(xmlDir, `${compound.id}.xml`), 'utf8')), 'compounddef')[0]!;
      const parts = compound.kind === 'example' ? ['detaileddescription'] : DESCRIPTIONS;
      const own = parts.flatMap((name) => children(def, name)).map((part) => `${xmlText(part, xmlDir)} ${customTitles(part)}`).join(' ');
      compare(compound.id, compound.doc, own);
      for (const section of children(def, 'sectiondef')) {
        const description = child(section, 'description');
        const title = textOf(child(section, 'header')).trim();
        if (description) {
          const shown = compound.sections.find((item) => item.title === title);
          expect(words(blockText(shown?.description ?? []))).toEqual(words(xmlText(description, xmlDir)));
        }
        for (const member of children(section, 'memberdef')) {
          const doc = model.get(member.attrs.id!);
          if (doc) compare(member.attrs.id!, doc, describedText(member, xmlDir));
          for (const value of children(member, 'enumvalue')) compare(value.attrs.id!, model.get(value.attrs.id!)!, describedText(value, xmlDir));
        }
      }
    }
    expect(compared).toBeGreaterThan(10);
  });

  test('sources are complete', () => {
    const { site, xmlDir } = project();
    for (const source of Object.values(site.sources)) {
      const def = children(parseXml(readFileSync(join(xmlDir, `${source.id}.xml`), 'utf8')), 'compounddef')[0]!;
      const written = children(child(def, 'programlisting'), 'codeline').map(textOf);
      expect(source.lines.map((line) => line.spans.map((span) => span.s).join(''))).toEqual(written);
      // With STRIP_CODE_COMMENTS, which is on by default, Doxygen leaves out lines: there may be gaps, but never backwards.
      expect(source.lines.every((line, i) => line.n! > (source.lines[i - 1]?.n ?? 0))).toBe(true);
    }
  });
}
