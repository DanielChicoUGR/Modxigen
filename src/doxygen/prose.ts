/**
 * Descriptions: the mixed content of Doxygen to blocks and inlines.
 *
 * Doxygen puts blocks inside paragraphs and even inside bold text, and HTML allows neither. So everything becomes first a
 * flat run of pieces, inline or block, and paragraphs are cut around the blocks.
 */
import { posix } from 'node:path';
import type { Block, Doc, Id, Inline, ListItem, NoteKind, ParamDoc, TableCell } from '../model/types';
import { CHARACTERS } from './characters';
import { snippet, textLines } from './code';
import type { Assets } from './files';
import type { Words } from './words';
import { child, children, decode, elements, field, isEl, textOf, type El, type Node } from './xml';

type Piece = { inline: Inline } | { block: Block };

/** What the prose needs to know about the rest of the project. */
export interface Links {
  /** The id a refid leads to, if it has a page. */
  resolve(refid: string | undefined): Id | undefined;
  /** The id of a heading or an anchor in its page. Undefined when it is not worth an element of its own. */
  idOf(el: El): string | undefined;
  /** The documented file or page at a path of the project, or the heading of it that a fragment names. */
  file(path: string, fragment?: string): Id | undefined;
  /** Path in the repository of what a file of the project links to. */
  inRepository(path: string, link: string): string | undefined;
}

export interface Place {
  /** File the text was written in, to follow its relative links. */
  file?: string;
  /** Language of code without a declared one. */
  lang: string;
  /** In a guide, a titled paragraph is part of the text and stays where it is. */
  guide?: boolean;
}

type Target = Doc | undefined;

const MARKUP: Record<string, 'code' | 'em' | 'strong' | 'del' | 'u' | 'sub' | 'sup' | 'small'> = {
  bold: 'strong', emphasis: 'em', computeroutput: 'code', s: 'del', strike: 'del', del: 'del', underline: 'u', ins: 'u',
  subscript: 'sub', superscript: 'sup', small: 'small', cite: 'em',
};

/** Elements that only group others. */
const TRANSPARENT = new Set(['internal', 'parblock', 'copydoc', 'center', 'language']);

/** Written for other outputs (LaTeX, man…) or for an index on paper: Doxygen does not show them in a web either. */
const NOT_FOR_WEB = new Set(['latexonly', 'manonly', 'rtfonly', 'docbookonly', 'indexentry']);

const NOTES: Record<string, NoteKind> = {
  note: 'note', warning: 'warning', attention: 'attention', important: 'important', remark: 'remark',
};

const LISTED = /^(todo|bug|test|deprecated)_/;

const DIAGRAMS: Record<string, { engine: 'dot' | 'plantuml' | 'mermaid' | 'msc'; folders: string }> = {
  dot: { engine: 'dot', folders: 'DOTFILE_DIRS' },
  msc: { engine: 'msc', folders: 'MSCFILE_DIRS' },
  plantuml: { engine: 'plantuml', folders: 'PLANTUMLFILE_DIRS' },
  mermaid: { engine: 'mermaid', folders: 'MERMAIDFILE_DIRS' },
};

export const emptyDoc = (): Doc => ({
  brief: [], body: [], tparams: [], params: [], returns: [], retvals: [], throws: [], pre: [], post: [], invariant: [],
  see: [], since: [], other: [],
});

const collapse = (text: string): string => text.replace(/[ \t\r\n\f]+/g, ' ');

/** Joins texts and removes the blanks at both ends, which come from the layout of the XML. */
export function tidy(inlines: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const inline of inlines) {
    const last = out[out.length - 1];
    if (inline.t === 'text' && last?.t === 'text') last.v = collapse(last.v + inline.v);
    else out.push(inline.t === 'text' ? { ...inline } : inline);
  }
  const first = out[0];
  if (first?.t === 'text' && !(first.v = first.v.replace(/^ +/, ''))) out.shift();
  const last = out[out.length - 1];
  if (last?.t === 'text' && !(last.v = last.v.replace(/ +$/, ''))) out.pop();
  return out;
}

export function plain(inlines: Inline[]): string {
  return inlines.map((inline) => {
    if (inline.t === 'text') return inline.v;
    if (inline.t === 'math') return inline.tex;
    if (inline.t === 'image') return inline.alt;
    if (inline.t === 'br') return ' ';
    return 'c' in inline ? plain(inline.c) : '';
  }).join('');
}

/** Text of a block when only inline content is possible. */
function blockText(block: Block): string {
  switch (block.t) {
    case 'para': case 'heading': return plain(block.c);
    case 'codeblock': return block.lines.map((line) => line.spans.map((span) => span.s).join('')).join('\n');
    case 'diagram': return block.source;
    case 'html': return block.html;
    case 'list': return block.items.map((item) => item.body.map(blockText).join(' ')).join(' ');
    case 'terms': return block.items.map((item) => `${plain(item.term)} ${item.body.map(blockText).join(' ')}`).join(' ');
    case 'table': return block.rows.flat().map((cell) => cell.body.map(blockText).join(' ')).join(' ');
    case 'note': case 'quote': return block.body.map(blockText).join(' ');
    case 'details': return `${plain(block.summary)} ${block.body.map(blockText).join(' ')}`;
    case 'rule': return '';
  }
}

export class Prose {
  constructor(
    private readonly links: Links,
    private readonly assets: Assets,
    private readonly words: Words,
  ) {}

  /** The documentation of a compound, a member or an enum value. */
  doc(el: El, place: Place): Doc {
    const doc = emptyDoc();
    const brief = child(el, 'briefdescription');
    if (brief) {
      const blocks = this.blocks(brief, place, doc);
      const isText = (block: Block): boolean => block.t === 'para';
      doc.brief = tidy(blocks.filter(isText).flatMap((block) => [...(block as { c: Inline[] }).c, { t: 'text', v: ' ' } as const]));
      doc.body.push(...blocks.filter((block) => !isText(block)));
    }
    for (const name of ['detaileddescription', 'inbodydescription']) {
      const text = child(el, name);
      if (text) doc.body.push(...this.blocks(text, place, doc));
    }
    return doc;
  }

  /** Content of an element that holds paragraphs and sections. */
  blocks(el: El, place: Place, doc?: Target): Block[] {
    const blocks: Block[] = [];
    let run: Node[] = [];
    const flush = (): void => {
      if (run.length) blocks.push(...this.paragraphs(this.pieces(run, place, doc)));
      run = [];
    };
    for (const kid of el.kids) {
      const section = isEl(kid) ? /^sect([1-6])$/.exec(kid.name) : null;
      if (isEl(kid) && (section || kid.name === 'para' || TRANSPARENT.has(kid.name))) {
        flush();
        if (section) blocks.push(...this.section(kid, Number(section[1]), place, doc));
        else if (kid.name === 'para') blocks.push(...this.paragraphs(this.pieces(kid.kids, place, doc)));
        else blocks.push(...this.blocks(kid, place, doc));
      } else if (isEl(kid) && kid.name === 'title') {
        flush();
        const title = this.inlines(kid.kids, place);
        if (title.length) blocks.push({ t: 'para', c: [{ t: 'strong', c: title }] });
      } else run.push(kid);
    }
    flush();
    return joinBlocks(blocks);
  }

  inlines(nodes: Node[], place: Place): Inline[] {
    return tidy(this.pieces(nodes, place, undefined).map((piece) =>
      'inline' in piece ? piece.inline : { t: 'text', v: ` ${blockText(piece.block)} ` }));
  }

  private section(el: El, level: number, place: Place, doc: Target): Block[] {
    const title = child(el, 'title');
    const rest: El = { ...el, kids: el.kids.filter((kid) => kid !== title) };
    const body = this.blocks(rest, place, doc);
    if (!title) return body;
    return [this.heading(el, title.kids, level + 1, place), ...body];
  }

  private heading(el: El, title: Node[], level: number, place: Place): Block {
    const capped = Math.min(Math.max(level, 2), 6) as 2 | 3 | 4 | 5 | 6;
    return { t: 'heading', level: capped, id: this.links.idOf(el) ?? '', c: this.inlines(title, place) };
  }

  /** Cuts a run of pieces into paragraphs around the blocks. */
  private paragraphs(pieces: Piece[]): Block[] {
    const blocks: Block[] = [];
    let run: Inline[] = [];
    const flush = (): void => {
      const c = tidy(run);
      if (c.length) blocks.push({ t: 'para', c });
      run = [];
    };
    for (const piece of pieces) {
      if ('inline' in piece) run.push(piece.inline);
      else {
        flush();
        blocks.push(piece.block);
      }
    }
    flush();
    return blocks;
  }

  private pieces(nodes: Node[], place: Place, doc: Target): Piece[] {
    const forWeb = nodes.some((node) => isEl(node) && node.name === 'image' && node.attrs.type === 'html');
    return nodes.flatMap((node): Piece[] => {
      if (typeof node === 'string') return [text(collapse(node))];
      // The same picture is repeated once for each output format.
      if (node.name === 'image' && !['html', forWeb ? '' : 'xml', undefined].includes(node.attrs.type)) return [];
      return this.element(node, place, doc);
    });
  }

  private element(el: El, place: Place, doc: Target): Piece[] {
    const { name, attrs, kids } = el;
    if (name === 'para' && !kids.length) return [text('¶')];
    const character = CHARACTERS.get(name);
    if (character !== undefined && !kids.length) return [text(character)];
    const markup = MARKUP[name];
    if (markup) return wrap(this.pieces(kids, place, doc), (c) => ({ t: markup, c }));
    if (TRANSPARENT.has(name)) {
      const holdsBlocks = elements(el).some((kid) => kid.name === 'para' || /^sect\d$/.test(kid.name));
      return holdsBlocks ? this.blocks(el, place, doc).map(asBlock) : this.pieces(kids, place, doc);
    }
    if (NOT_FOR_WEB.has(name)) return [];

    const diagram = DIAGRAMS[name.replace(/file$/, '')];
    if (diagram) return this.diagram(el, diagram);

    switch (name) {
      case 'ref': {
        const id = this.links.resolve(attrs.refid);
        const inside = this.pieces(kids, place, doc);
        return id ? wrap(inside, (c) => ({ t: 'ref', id, c })) : inside;
      }
      case 'ulink': return this.link(el, place, doc);
      case 'anchor': {
        const id = this.links.idOf(el);
        return id ? [{ inline: { t: 'anchor', id } }] : [];
      }
      case 'linebreak': return [{ inline: { t: 'br' } }];
      case 'emoji': return [text(decode(attrs.unicode ?? attrs.name ?? ''))]; // Doxygen escapes it twice.
      case 'formula': return [{ inline: formula(textOf(el).trim()) }];
      case 'image': return this.image(el);
      case 'javadocliteral': return [text(collapse(textOf(el)))];
      case 'javadoccode': {
        const code = textOf(el);
        return code.trim().includes('\n')
          ? [codeblock(place.lang, kids)]
          : [{ inline: { t: 'code', c: [{ t: 'text', v: code }] } }];
      }
      case 'hruler': return [{ block: { t: 'rule' } }];
      case 'verbatim': case 'preformatted': return [codeblock('text', kids, this.links)];
      case 'programlisting': return [{ block: { t: 'codeblock', ...snippet(el, place.lang, (id) => this.links.resolve(id)) } }];
      case 'htmlonly': return [{ block: { t: 'html', html: textOf(el) } }];
      case 'heading': return [{ block: this.heading(el, kids, Number(attrs.level ?? 1) + 1, place) }];
      case 'itemizedlist': case 'orderedlist': return [{ block: this.list(el, place, doc) }];
      case 'variablelist': return [{ block: this.terms(el, place, doc) }];
      case 'table': return [{ block: this.table(el, place, doc) }];
      case 'blockquote': return [{ block: { t: 'quote', body: this.blocks(el, place, doc) } }];
      case 'details': {
        const summary = child(el, 'summary');
        const body = this.blocks({ ...el, kids: kids.filter((kid) => kid !== summary) }, place, doc);
        return [{ block: { t: 'details', summary: this.inlines(summary?.kids ?? [], place), body } }];
      }
      case 'simplesect': return this.simplesect(el, place, doc);
      case 'simplesectsep': return [];
      case 'parameterlist': return this.parameters(el, place, doc);
      case 'xrefsect': return this.xrefsect(el, place, doc);
      case 'toclist':
        return [{ block: { t: 'list', ordered: false, items: children(el, 'tocitem').map((item) => ({
          body: [{ t: 'para', c: this.inlines([{ name: 'ref', attrs: { refid: item.attrs.id ?? '' }, kids: item.kids }], place) }],
        })) } }];
      // Whatever a newer Doxygen adds is shown as its content.
      default: return this.pieces(kids, place, doc);
    }
  }

  private link(el: El, place: Place, doc: Target): Piece[] {
    const url = el.attrs.url ?? '';
    // A link cannot contain another one.
    const inside = mapInlines(this.pieces(el.kids, place, doc), unlink);
    if (!url) return inside;
    if (/^([a-z][a-z\d+.-]*:|\/|#)/i.test(url)) return wrap(inside, (c) => ({ t: 'link', href: url, c }));
    const [path = '', fragment] = url.split('#').map(unescaped);
    const file = place.file ?? '';
    const id = this.links.file(posix.join(posix.dirname(file), path), fragment) ?? this.links.file(posix.normalize(path), fragment);
    if (id) return wrap(inside, (c) => ({ t: 'ref', id, c }));
    const target = this.links.inRepository(file, path);
    if (!target) return inside;
    const href = target.split('/').map(encodeURIComponent).join('/') + (fragment ? `#${encodeURIComponent(fragment)}` : '');
    return wrap(inside, (c) => ({ t: 'link', href, c }));
  }

  private image(el: El): Piece[] {
    const { name = '', alt, width, height } = el.attrs;
    const caption = collapse(textOf(el) || el.attrs.caption || '').trim();
    const label = alt || caption;
    const remote = /^([a-z][a-z\d+.-]*:|\/\/)/i.test(name);
    const file = remote ? undefined : (this.assets.image(name) ?? this.assets.image(unescaped(name)));
    // Without the file, the text that describes it is all there is to show.
    if (!remote && !file) return [text(label || name)];
    const src = file ? `/assets/${this.assets.copy(file)}` : name;
    return [{ inline: {
      t: 'image', src, alt: label, ...(width ? { width } : {}), ...(height ? { height } : {}), ...(caption ? { caption } : {}),
    } }];
  }

  private diagram(el: El, kind: { engine: 'dot' | 'plantuml' | 'mermaid' | 'msc'; folders: string }): Piece[] {
    const { engine, folders } = kind;
    const inFile = el.name.endsWith('file');
    const source = inFile ? this.assets.read(el.attrs.name ?? '', folders) : textOf(el);
    const caption = collapse((inFile ? textOf(el) : '') || el.attrs.caption || '').trim();
    if (source === undefined) return [text(caption || el.attrs.name || '')];
    const kindOfUml = el.attrs.engine ?? 'uml';
    const body = source.replace(/^\s*\n|\s+$/g, '');
    const complete = engine === 'plantuml' && !body.startsWith('@start') ? `@start${kindOfUml}\n${body}\n@end${kindOfUml}` : body;
    return [{ block: { t: 'diagram', engine, source: complete, ...(caption ? { caption } : {}) } }];
  }

  private list(el: El, place: Place, doc: Target): Block {
    const start = Number(el.attrs.start ?? children(el, 'listitem')[0]?.attrs.value ?? 1);
    return {
      t: 'list',
      ordered: el.name === 'orderedlist',
      ...(start !== 1 ? { start } : {}),
      items: children(el, 'listitem').map((item): ListItem => ({
        ...(item.attrs.override ? { checked: item.attrs.override === 'checked' } : {}),
        body: this.blocks(item, place, doc),
      })),
    };
  }

  private terms(el: El, place: Place, doc: Target): Block {
    const items: { term: Inline[]; body: Block[] }[] = [];
    for (const kid of elements(el)) {
      if (kid.name === 'varlistentry') items.push({ term: this.inlines(child(kid, 'term')?.kids ?? [], place), body: [] });
      else items[items.length - 1]?.body.push(...this.blocks(kid, place, doc));
    }
    return { t: 'terms', items };
  }

  private table(el: El, place: Place, doc: Target): Block {
    const caption = child(el, 'caption');
    const id = caption && this.links.idOf(caption);
    const label = caption ? this.inlines(caption.kids, place) : [];
    if (id) label.unshift({ t: 'anchor', id });
    const span = (value: string | undefined): number | undefined => (Number(value) > 1 ? Number(value) : undefined);
    const rows = children(el, 'row').map((row) => children(row, 'entry').map((entry): TableCell => {
      const { align, colspan, rowspan, thead } = entry.attrs;
      return {
        header: thead === 'yes',
        ...(align === 'left' || align === 'center' || align === 'right' ? { align } : {}),
        ...(span(colspan) ? { colspan: span(colspan) } : {}),
        ...(span(rowspan) ? { rowspan: span(rowspan) } : {}),
        body: this.blocks(entry, place, doc),
      };
    }));
    return { t: 'table', ...(label.length ? { caption: label } : {}), rows };
  }

  private simplesect(el: El, place: Place, doc: Target): Piece[] {
    const kind = el.attrs.kind ?? 'par';
    const titleEl = child(el, 'title');
    const title = titleEl ? this.inlines(titleEl.kids, place) : [];
    const body = this.blocks({ ...el, kids: el.kids.filter((kid) => kid !== titleEl) }, place, doc);
    const note = NOTES[kind];
    if (note) return [asBlock({ t: 'note', kind: note, body })];

    if (doc) {
      switch (kind) {
        case 'return': doc.returns.push(...body); return [];
        case 'since': doc.since.push(...body); return [];
        case 'see': case 'pre': case 'post': case 'invariant': doc[kind].push(body); return [];
        case 'author': case 'authors': case 'version': case 'date': case 'copyright':
          doc.other.push({ title: [{ t: 'text', v: this.words[kind] }], body });
          return [];
      }
      if (title.length && !place.guide) {
        doc.other.push({ title, body });
        return [];
      }
    }
    // \par without a title only separates paragraphs.
    return title.length ? [asBlock({ t: 'note', kind: 'custom', title, body })] : body.map(asBlock);
  }

  private parameters(el: El, place: Place, doc: Target): Piece[] {
    const items = children(el, 'parameteritem').map((item): ParamDoc => {
      const lists = children(item, 'parameternamelist');
      const names = lists.flatMap((list) => children(list, 'parametername'));
      const types = lists.flatMap((list) => children(list, 'parametertype'));
      const direction = names[0]?.attrs.direction;
      const id = names.map((name) => this.links.resolve(child(name, 'ref')?.attrs.refid)).find(Boolean);
      const description = child(item, 'parameterdescription');
      return {
        name: names.map((name) => textOf(name).trim()).join(', '),
        ...(id ? { id } : {}),
        ...(direction === 'in' || direction === 'out' || direction === 'inout' ? { direction } : {}),
        ...(types.length ? { type: tidy(types.flatMap((type, i) => [{ t: 'text', v: i ? ' | ' : '' } as const, ...this.inlines(type.kids, place)])) } : {}),
        body: description ? this.blocks(description, place, doc) : [],
      };
    });
    if (doc) {
      switch (el.attrs.kind) {
        case 'param': doc.params.push(...items); return [];
        case 'templateparam': doc.tparams.push(...items); return [];
        case 'retval': doc.retvals.push(...items); return [];
        case 'exception': doc.throws.push(...items); return [];
      }
    }
    return [asBlock({ t: 'terms', items: items.map((item) => ({ term: [{ t: 'code', c: [{ t: 'text', v: item.name }] }], body: item.body })) })];
  }

  private xrefsect(el: El, place: Place, doc: Target): Piece[] {
    const description = child(el, 'xrefdescription');
    const body = description ? this.blocks(description, place, doc) : [];
    const listed = LISTED.exec(el.attrs.id ?? '')?.[1] as NoteKind | undefined;
    if (listed) return [asBlock({ t: 'note', kind: listed, body })];
    const id = this.links.resolve(el.attrs.id);
    const label: Inline[] = [{ t: 'text', v: field(el, 'xreftitle') ?? '' }];
    return [asBlock({ t: 'note', kind: 'custom', title: id ? [{ t: 'ref', id, c: label }] : label, body })];
  }
}

/** "my%20file.png" is how a path with blanks is written in Markdown. */
function unescaped(path: string): string {
  try { return decodeURIComponent(path); } catch { return path; }
}

const text = (v: string): Piece => ({ inline: { t: 'text', v } });
const asBlock = (block: Block): Piece => ({ block });

/** Puts each run of inline pieces inside `make`, and leaves the blocks out. */
function wrap(pieces: Piece[], make: (c: Inline[]) => Inline): Piece[] {
  const out: Piece[] = [];
  let run: Inline[] = [];
  const flush = (): void => {
    if (run.length) out.push({ inline: make(run) });
    run = [];
  };
  for (const piece of pieces) {
    if ('inline' in piece) {
      const last = run[run.length - 1];
      if (piece.inline.t === 'text' && last?.t === 'text') last.v += piece.inline.v;
      else run.push(piece.inline);
    } else {
      flush();
      out.push(piece);
    }
  }
  flush();
  return out;
}

const mapInlines = (pieces: Piece[], change: (inline: Inline) => Inline[]): Piece[] =>
  pieces.flatMap((piece): Piece[] => ('inline' in piece ? change(piece.inline).map((inline) => ({ inline })) : [piece]));

function unlink(inline: Inline): Inline[] {
  if (inline.t === 'ref' || inline.t === 'link') return inline.c.flatMap(unlink);
  return 'c' in inline ? [{ ...inline, c: inline.c.flatMap(unlink) }] : [inline];
}

function codeblock(lang: string, kids: Node[], links?: Links): Piece {
  const lines = textLines(kids, (id) => links?.resolve(id));
  return asBlock({ t: 'codeblock', lang, highlighted: lines.some((line) => line.spans.some((span) => span.ref)), lines });
}

function formula(source: string): Inline {
  const inline = /^\$(.*)\$$/s.exec(source) ?? /^\\\((.*)\\\)$/s.exec(source);
  if (inline) return { t: 'math', tex: inline[1]!.trim(), display: false };
  const display = /^\\\[(.*)\\\]$/s.exec(source)?.[1] ?? source;
  // eqnarray is Doxygen's own example, and no renderer for the web knows it. This is its definition.
  const tex = display.replace(/\\begin\{eqnarray\*?\}/g, '\\begin{array}{rcl}').replace(/\\end\{eqnarray\*?\}/g, '\\end{array}');
  return { t: 'math', tex: tex.trim(), display: true };
}

const onlyAnchors = (inlines: Inline[]): boolean => inlines.every((inline) => inline.t === 'anchor');

/** Two repairs: Doxygen starts a new list after some checkboxes, and leaves anchors alone in a paragraph. */
function joinBlocks(blocks: Block[]): Block[] {
  const out: Block[] = [];
  const isTasks = (block: Block | undefined): block is Extract<Block, { t: 'list' }> =>
    block?.t === 'list' && !block.ordered && block.items.length > 0 && block.items.every((item) => item.checked !== undefined);
  for (const block of blocks) {
    const last = out[out.length - 1];
    if (isTasks(block) && isTasks(last)) last.items.push(...block.items);
    else if (block.t === 'para' && last?.t === 'para' && onlyAnchors(last.c)) last.c.push(...block.c);
    else out.push(block);
  }
  return out;
}

