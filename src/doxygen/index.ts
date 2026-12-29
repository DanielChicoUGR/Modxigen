/** Reads the XML that Doxygen writes and returns the model of the site. */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { Block, Compound, Doc, Id, Inline, Location, Member, Section, Site } from '../model/types';
import { codeLines, conceptLines, languageNamed, languageOf } from './code';
import { Assets, Options } from './files';
import { graphs } from './graphs';
import { accessOf, bySectionOrder, linkedText, memberKind, params, relatedIds, sectionHeader, signature, splitEnums, verbatim } from './members';
import { readableName } from './names';
import { emptyDoc, plain, Prose, type Place } from './prose';
import { parentScope, Registry, type Entry, type MemberEntry } from './registry';
import { wordsFor, type Words } from './words';
import { child, children, field, parseXml, textOf, type El } from './xml';

export interface ReadOptions {
  /** Folder with index.xml. */
  xmlDir: string;
  /** Folder of the Doxyfile: its relative paths start there. */
  projectDir: string;
  /** Where the logo and the images of the documentation are copied to. */
  assetsDir: string;
  /** Version of ModXigen. */
  version: string;
}

export async function readSite(options: ReadOptions): Promise<Site> {
  const load = async (name: string): Promise<El> => parseXml(await readFile(join(options.xmlDir, `${name}.xml`), 'utf8'));
  const index = await load('index');
  const files = children(index, 'compound').map((compound) => compound.attrs.refid ?? '');
  const compounds: El[] = [];
  // One at a time: the text of each file is garbage as soon as it is parsed.
  for (const file of files) compounds.push(...children(await load(file), 'compounddef'));
  const doxyfile = existsSync(join(options.xmlDir, 'Doxyfile.xml')) ? await load('Doxyfile') : { name: 'doxyfile', attrs: {}, kids: [] };
  return new Reader(index, compounds, new Options(doxyfile), options).site();
}

const CLASSES = new Set(['class', 'struct', 'union', 'interface', 'enum', 'exception', 'protocol', 'category', 'service', 'singleton', 'type']);

class Reader {
  private readonly lang: string;
  private readonly words: Words;
  private readonly registry: Registry;
  private readonly assets: Assets;
  private readonly prose: Prose;
  private readonly converted = new Map<Id, Member>();

  constructor(
    private readonly index: El,
    compounds: El[],
    private readonly settings: Options,
    private readonly options: ReadOptions,
  ) {
    // Doxygen says "en-US" for English; the region only matters when it changes the text, as in "pt-BR" or "zh-TW".
    const lang = index.attrs['xml:lang'] ?? 'en';
    this.lang = lang === 'en-US' ? 'en' : lang;
    this.words = wordsFor(this.lang);
    this.registry = new Registry(compounds, options.projectDir, settings.text('PROJECT_NAME'), this.words);
    this.assets = new Assets(settings, options.xmlDir, options.projectDir, options.assetsDir);
    this.prose = new Prose(this.registry, this.assets, this.words);
  }

  site(): Site {
    const compounds: Record<Id, Compound> = {};
    for (const entry of this.registry.entries.values()) compounds[entry.id] = this.compound(entry);
    this.setParents(compounds);

    const sources = this.sources();
    const all = Object.values(compounds);
    const members = Array.from(this.converted.values());
    const count = (test: (member: Member) => boolean): number => members.filter(test).length;
    const logo = this.assets.find(this.settings.text('PROJECT_LOGO'), 'IMAGE_PATH');
    const home = compounds['indexpage']?.id;
    return {
      project: {
        name: this.settings.text('PROJECT_NAME'),
        number: this.settings.text('PROJECT_NUMBER'),
        brief: this.settings.text('PROJECT_BRIEF'),
        ...(logo ? { logo: this.assets.copy(logo) } : {}),
        lang: this.lang,
      },
      compounds,
      sources,
      urls: this.registry.urls,
      names: this.registry.names,
      ...(home ? { home } : {}),
      roots: this.roots(all.filter((compound) => compound.id !== home)),
      stats: {
        files: all.filter((compound) => compound.kind === 'file').length,
        lines: Object.values(sources).reduce((sum, source) => sum + (source.lines[source.lines.length - 1]?.n ?? 0), 0),
        types: all.filter((compound) => CLASSES.has(compound.kind) || compound.kind === 'concept').length
          + count((member) => member.kind === 'enum' || member.kind === 'typedef'),
        functions: count((member) => ['function', 'signal', 'slot'].includes(member.kind)),
      },
      generator: { doxygen: this.index.attrs.version ?? '', modxigen: this.options.version },
    };
  }

  // ---------- Compounds ----------

  private place(entry: Entry): Place {
    return {
      file: entry.path,
      lang: entry.language ? languageNamed(entry.language) : 'text',
      guide: entry.kind === 'page' || entry.kind === 'example' || entry.kind === 'group',
    };
  }

  private compound(entry: Entry): Compound {
    const { el, id, kind } = entry;
    const { resolve } = this.registry;
    const place = this.place(entry);
    const doc = this.prose.doc(el, place);
    if (kind === 'example') dropRepeatedBrief(doc);
    for (const part of children(child(el, 'conceptparts'), 'docpart')) doc.body.push(...this.prose.blocks(part, place, doc));
    const requirements = child(el, 'requirementslist');
    if (requirements) doc.body.push(this.requirements(requirements, place));
    this.addRequirements(el, doc, place);

    const template = child(el, 'templateparamlist');
    const requires = linkedText(child(el, 'requiresclause'), resolve, verbatim);
    const initializer = kind === 'concept' ? conceptLines(el, resolve) : undefined;
    const location = this.location(el, kind === 'dir');
    const inner = (name: string): Id[] => relatedIds(el, name, resolve);
    return {
      id,
      kind,
      name: entry.name,
      title: entry.title,
      url: entry.url,
      language: entry.language,
      doc,
      ...(location ? { location } : {}),
      access: accessOf(el.attrs.prot),
      modifiers: [
        ...['final', 'inline', 'sealed', 'abstract'].filter((flag) => el.attrs[flag] === 'yes'),
        ...children(el, 'qualifier').map((qualifier) => textOf(qualifier).trim()),
      ],
      ...(template ? { template: params(children(template, 'param'), resolve, (note) => this.briefOf(note, place)) } : {}),
      ...(requires.length ? { requires } : {}),
      bases: this.bases(el, 'basecompoundref', entry.separator),
      derived: this.bases(el, 'derivedcompoundref', entry.separator),
      sections: this.sections(entry, place),
      inner: {
        classes: this.inSourceOrder(inner('innerclass')),
        namespaces: this.byName(inner('innernamespace')),
        files: this.byName(inner('innerfile')),
        dirs: this.byName(inner('innerdir')),
        groups: inner('innergroup'),
        pages: inner('innerpage'),
        concepts: this.inSourceOrder(inner('innerconcept')),
      },
      includes: this.includes(el, 'includes'),
      includedBy: this.includes(el, 'includedby'),
      graphs: graphs(el, id, resolve, (label) => this.fileLabel(label)),
      outline: outline(doc.body),
      ...(initializer ? { initializer } : {}),
      anonymous: entry.title.startsWith(`(${this.words.anonymous}`),
    };
  }

  private briefOf(el: El, place: Place): Inline[] {
    return this.prose.blocks(el, place).flatMap((block) => (block.t === 'para' ? block.c : []));
  }

  private bases(el: El, name: string, separator: string): Compound['bases'] {
    return children(el, name).map((base) => {
      const id = this.registry.resolve(base.attrs.refid);
      return {
        ...(id ? { id } : {}),
        name: readableName(textOf(base).trim(), separator, this.words.anonymous).full,
        access: accessOf(base.attrs.prot),
        virtual: base.attrs.virt === 'virtual',
      };
    });
  }

  /** Doxygen writes who includes a file with its absolute path if nothing strips it. */
  private fileLabel(label: string): string {
    return isAbsolute(label) ? this.registry.paths.shown(label) : label;
  }

  private includes(el: El, name: string): Compound['includes'] {
    return children(el, name).map((include) => {
      const id = this.registry.resolve(include.attrs.refid);
      return { name: this.fileLabel(textOf(include).trim()), ...(id ? { id } : {}), local: include.attrs.local === 'yes' };
    });
  }

  private location(el: El, isDir: boolean): Location | undefined {
    const at = child(el, 'location')?.attrs;
    if (!at?.file || at.file.startsWith('[') || isDir) return undefined;
    // Where it is declared comes first: that is the line a reader looks for. The body is linked apart.
    const file = this.registry.paths.shown(at.declfile ?? at.file);
    // The lists that Doxygen generates (todo, bugs…) give their own name as the file.
    if (!this.registry.file(file) && !at.line) return undefined;
    const start = Number(at.bodystart);
    const end = Number(at.bodyend);
    return {
      file,
      line: Number(at.declline ?? at.line ?? 1),
      ...(at.bodyfile && start > 0 ? { bodyFile: this.registry.paths.shown(at.bodyfile), bodyStart: start } : {}),
      ...(at.bodyfile && start > 0 && end >= start ? { bodyEnd: end } : {}),
    };
  }

  // ---------- Requirements (\requirement, \satisfies, \verifies) ----------

  private requirements(list: El, place: Place): Block {
    return {
      t: 'terms',
      items: children(list, 'requirement').map((item) => ({
        term: [this.reference(`requirement_${item.attrs.refid}`, this.prose.inlines(child(item, 'title')?.kids ?? [], place))],
        body: (['satisfiedby', 'verifiedby'] as const).flatMap((name): Block[] => {
          const by = children(item, name);
          if (!by.length) return [];
          const links = by.flatMap((ref, i): Inline[] => [
            { t: 'text', v: i ? ', ' : `${this.words[name]}: ` },
            this.reference(ref.attrs.refid, [{ t: 'text', v: textOf(ref).trim() }]),
          ]);
          return [{ t: 'para', c: links }];
        }),
      })),
    };
  }

  private addRequirements(el: El, doc: Doc, place: Place): void {
    for (const name of ['satisfies', 'verifies'] as const) {
      const items = children(child(el, name), 'requirement');
      if (!items.length) continue;
      const body = items.map((item): Block => {
        const written = this.prose.inlines(item.kids, place);
        const id = this.registry.resolve(item.attrs.refid);
        const label: Inline[] = [{ t: 'text', v: (id && this.registry.names[id]) ?? item.attrs.refid ?? '' }];
        return { t: 'para', c: [this.reference(item.attrs.refid, written.length ? written : label)] };
      });
      doc.other.push({ title: [{ t: 'text', v: this.words[name] }], body });
    }
  }

  private reference(refid: string | undefined, c: Inline[]): Inline {
    const id = this.registry.resolve(refid);
    return id ? { t: 'ref', id, c } : { t: 'text', v: plain(c) };
  }

  // ---------- Members ----------

  private sections(entry: Entry, place: Place): Section[] {
    return children(entry.el, 'sectiondef').flatMap((el): Section[] => {
      const title = field(el, 'header');
      const description = child(el, 'description');
      const blocks = description ? this.prose.blocks(description, place) : [];
      const listed = [...children(el, 'memberdef').map((member) => member.attrs.id), ...children(el, 'member').map((member) => member.attrs.refid)]
        .map((id) => this.registry.members.get(id ?? ''))
        .filter((member): member is MemberEntry => member !== undefined)
        .map((member) => this.member(member));
      const section: Section = {
        ...sectionHeader(el.attrs.kind ?? ''),
        ...(title ? { title } : {}),
        ...(blocks.length ? { description: blocks } : {}),
        members: withoutShadows(listed, entry.id),
      };
      if (!title) return splitEnums(section);
      // An author's group has no access of its own: it is as visible as its most visible member.
      const access = (['public', 'package', 'protected'] as const).find((level) => listed.some((member) => member.access === level));
      return [{ ...section, access: access ?? 'private' }];
    }).sort(bySectionOrder);
  }

  private member(entry: MemberEntry): Member {
    const known = this.converted.get(entry.id);
    if (known) return known;
    const { el, id, owner } = entry;
    const { resolve } = this.registry;
    const at = child(el, 'location')?.attrs.file;
    const place: Place = { file: at && this.registry.paths.shown(at), lang: this.place(owner).lang };
    const doc = this.prose.doc(el, place);
    this.addRequirements(el, doc, place);
    const template = child(el, 'templateparamlist');
    const initializer = linkedText(child(el, 'initializer'), resolve, (text) => text.replace(/^=\s+/, '= '));
    const location = this.location(el, false);
    const brief = (note: El): Inline[] => this.briefOf(note, place);
    const member: Member = {
      id,
      kind: memberKind(el),
      name: entry.name,
      qualified: entry.qualified,
      url: entry.url,
      anchor: entry.anchor,
      owner: owner.id,
      doc,
      ...signature(el, resolve),
      ...(template ? { template: params(children(template, 'param'), resolve, brief) } : {}),
      params: params(children(el, 'param'), resolve, brief),
      access: accessOf(el.attrs.prot),
      ...(initializer.length ? { initializer } : {}),
      enumValues: children(el, 'enumvalue').map((value) => {
        const start = field(value, 'initializer');
        return {
          id: value.attrs.id ?? '',
          anchor: entry.values.get(value.attrs.id ?? '') ?? '',
          name: field(value, 'name') ?? '',
          ...(start ? { initializer: start } : {}),
          doc: this.prose.doc(value, place),
        };
      }),
      ...(el.attrs.strong === 'yes' ? { strong: true } : {}),
      ...(location ? { location } : {}),
      reimplements: relatedIds(el, 'reimplements', resolve),
      reimplementedBy: relatedIds(el, 'reimplementedby', resolve),
      references: relatedIds(el, 'references', resolve),
      referencedBy: relatedIds(el, 'referencedby', resolve),
    };
    this.converted.set(id, member);
    return member;
  }

  // ---------- The rest of the site ----------

  private sources(): Site['sources'] {
    const sources: Site['sources'] = {};
    for (const [id, url] of this.registry.sourceUrls) {
      const { el, name } = this.registry.entries.get(id)!;
      // Doxygen numbers the lines only in the languages that it highlights.
      const lines = codeLines(child(el, 'programlisting')!, this.registry.resolve).map((line, i) => ({ ...line, n: line.n ?? i + 1 }));
      sources[id] = { id, path: name, url, language: languageOf(name), lines };
    }
    return sources;
  }

  private setParents(compounds: Record<Id, Compound>): void {
    const byName = new Map<string, Id>();
    for (const { id, kind, raw } of this.registry.entries.values()) {
      if (CLASSES.has(kind) || kind === 'namespace') byName.set(raw, id);
    }
    for (const { id, kind, raw, el } of this.registry.entries.values()) {
      if (CLASSES.has(kind) || kind === 'namespace' || kind === 'concept') {
        const parent = byName.get(parentScope(raw));
        if (parent) compounds[id]!.parent = parent;
      }
      if (el.attrs.kind === 'requirement' && compounds['requirements']) {
        compounds[id]!.parent = 'requirements';
        compounds['requirements'].inner.pages.push(id);
      }
    }
    for (const { id, inner } of Object.values(compounds)) {
      for (const kid of [...inner.files, ...inner.dirs, ...inner.groups, ...inner.pages]) {
        const compound = compounds[kid];
        if (compound && compound.id !== id) compound.parent ??= id;
      }
    }
  }

  private roots(compounds: Compound[]): Site['roots'] {
    const top = (test: (compound: Compound) => boolean): Id[] =>
      compounds.filter((compound) => test(compound) && (!compound.parent || compound.parent === 'indexpage')).map((compound) => compound.id);
    const kind = (wanted: string): Id[] => top((compound) => compound.kind === wanted);
    return {
      classes: this.byName(top((compound) => CLASSES.has(compound.kind))),
      namespaces: this.byName(kind('namespace')),
      dirs: this.byName(kind('dir')),
      files: this.byName(kind('file')),
      groups: kind('group'),
      pages: kind('page'),
      concepts: this.byName(kind('concept')),
      examples: kind('example'),
    };
  }

  private byName(ids: Id[]): Id[] {
    const order = new Intl.Collator(this.lang, { numeric: true });
    const name = (id: Id): string => this.registry.entries.get(id)?.name ?? '';
    return [...ids].sort((a, b) => order.compare(name(a), name(b)));
  }

  private inSourceOrder(ids: Id[]): Id[] {
    const place = (id: Id): [string, number] => {
      const el = this.registry.entries.get(id)?.el;
      const at = child(el, 'location')?.attrs;
      return [at?.file ?? '', Number(at?.line ?? 0)];
    };
    return [...ids].sort((a, b) => {
      const [fileA, lineA] = place(a);
      const [fileB, lineB] = place(b);
      return fileA === fileB ? lineA - lineB : fileA < fileB ? -1 : 1;
    });
  }
}

/** In examples, Doxygen writes the brief description again at the start of the long one. */
function dropRepeatedBrief(doc: Doc): void {
  const first = doc.body[0];
  if (first?.t === 'para' && doc.brief.length && plain(first.c) === plain(doc.brief)) doc.body.shift();
}

/** With \relatesalso, a namespace lists the function twice: its own entry and the one of the class. The first is enough. */
function withoutShadows(members: Member[], here: Id): Member[] {
  const same = (a: Member, b: Member): boolean =>
    a.name === b.name && a.location?.bodyFile === b.location?.bodyFile && a.location?.bodyStart === b.location?.bodyStart;
  return members.filter((member) => member.owner === here || !member.location?.bodyStart
    || !members.some((other) => other !== member && other.owner === here && same(member, other)));
}

function outline(blocks: Block[]): Compound['outline'] {
  return blocks.flatMap((block): Compound['outline'] => {
    if (block.t === 'heading') return [{ id: block.id, level: block.level, text: plain(block.c) }];
    if (block.t === 'note' || block.t === 'quote' || block.t === 'details') return outline(block.body);
    return [];
  });
}
