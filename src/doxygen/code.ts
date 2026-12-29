/** `<programlisting>` to lines of spans. */
import type { CodeLine, CodeSpan, Id, TokenClass } from '../model/types';
import { child, children, isEl, textOf, type El, type Node } from './xml';

const TOKENS: Record<string, TokenClass | undefined> = {
  comment: 'comment',
  preprocessor: 'preprocessor',
  keyword: 'keyword',
  keywordtype: 'type',
  keywordflow: 'flow',
  stringliteral: 'string',
  charliteral: 'char',
  xmlcdata: 'string',
  vhdlkeyword: 'keyword',
  vhdllogic: 'number',
  vhdlchar: 'char',
  vhdldigit: 'number',
};

/** File extension to the name highlighters use. Extensions that are already a name are not listed. */
const LANGUAGES: Record<string, string> = {
  h: 'cpp', hh: 'cpp', hpp: 'cpp', hxx: 'cpp', 'h++': 'cpp', cc: 'cpp', cxx: 'cpp', 'c++': 'cpp', ipp: 'cpp', inl: 'cpp',
  tpp: 'cpp', ixx: 'cpp', cppm: 'cpp', ino: 'cpp', py: 'python', pyw: 'python', pyi: 'python', js: 'javascript',
  ts: 'typescript', cs: 'csharp', m: 'objective-c', mm: 'objective-cpp', md: 'markdown', markdown: 'markdown',
  dox: 'markdown', rb: 'ruby', rs: 'rust', pl: 'perl', yml: 'yaml', bash: 'sh', f90: 'fortran', f95: 'fortran',
  f: 'fortran', for: 'fortran', vhd: 'vhdl', htm: 'html', unparsed: 'text', txt: 'text',
};

const BY_DOXYGEN_NAME: Record<string, string> = {
  'C++': 'cpp', 'C#': 'csharp', 'Objective-C': 'objective-c', Unknown: 'text',
};

/** Languages with a lexer in Doxygen: plain output from them is already highlighted, there was just nothing to color. */
const LEXERS = new Set([
  'c', 'cpp', 'java', 'python', 'csharp', 'd', 'php', 'objective-c', 'objective-cpp', 'javascript', 'typescript', 'idl',
  'fortran', 'vhdl', 'xml', 'html', 'sql', 'lex', 'tcl',
]);

/** Language of a file name or of an extension with its dot. */
export function languageOf(file: string): string {
  const extension = /\.([^./]+)$/.exec(file)?.[1]?.toLowerCase();
  if (!extension) return 'text';
  return LANGUAGES[extension] ?? extension;
}

export const languageNamed = (doxygen: string): string => BY_DOXYGEN_NAME[doxygen] ?? doxygen.toLowerCase();

export type Resolve = (refid: string | undefined) => Id | undefined;

/** Neighbours with the same look are joined: Doxygen splits a line in many more pieces than needed. */
function push(spans: CodeSpan[], s: string, k?: TokenClass, ref?: Id): void {
  if (!s) return;
  const last = spans[spans.length - 1];
  // A blank looks the same in any color, so it joins whatever comes before it.
  if (last && !last.ref && !ref && (last.k === k || !s.trim())) last.s += s;
  else spans.push({ s, ...(k && s.trim() ? { k } : {}), ...(ref ? { ref } : {}) });
}

/** `lines` are the `<codeline>` of a listing. */
export function codeLines(lines: El[], resolve: Resolve): CodeLine[] {
  return lines.map((line) => {
    const spans: CodeSpan[] = [];
    for (const highlight of children(line, 'highlight')) {
      const token = TOKENS[highlight.attrs.class ?? ''];
      for (const kid of highlight.kids) {
        push(spans, textOf(kid), token, isEl(kid) && kid.name === 'ref' ? resolve(kid.attrs.refid) : undefined);
      }
    }
    return { ...(line.attrs.lineno ? { n: Number(line.attrs.lineno) } : {}), spans };
  });
}

export interface Snippet { lang: string; highlighted: boolean; lines: CodeLine[] }

/** A listing inside the documentation. `fallback` is the language of the file the comment is in. */
export function snippet(listing: El, fallback: string, resolve: Resolve): Snippet {
  const lines = codeLines(children(listing, 'codeline'), resolve);
  const colored = lines.some((line) => line.spans.some((span) => span.k || span.ref));
  let lang = listing.attrs.filename ? languageOf(`x${listing.attrs.filename}`) : fallback;
  if (lang === 'text' && colored) lang = 'cpp';
  const highlighted = colored || LEXERS.has(lang);
  return { lang, highlighted, lines };
}

/** Plain or linked text to lines, for code that Doxygen does not write as a listing. */
export function textLines(nodes: Node[], resolve: Resolve): CodeLine[] {
  const lines: CodeLine[] = [{ spans: [] }];
  const walk = (node: Node, ref?: Id): void => {
    if (isEl(node) && node.name !== 'sp') {
      node.kids.forEach((kid) => walk(kid, node.name === 'ref' ? resolve(node.attrs.refid) : ref));
      return;
    }
    textOf(node).split('\n').forEach((text, i) => {
      if (i > 0) lines.push({ spans: [] });
      push(lines[lines.length - 1]!.spans, text, undefined, ref);
    });
  };
  nodes.forEach((node) => walk(node));
  const blank = (line: CodeLine | undefined): boolean => !!line && line.spans.every((span) => !span.s.trim());
  while (blank(lines[0])) lines.shift();
  while (blank(lines[lines.length - 1])) lines.pop();
  return lines;
}

/** The constraint of a concept: highlighted if Doxygen split it in parts, plain otherwise. */
export function conceptLines(compound: El, resolve: Resolve): CodeLine[] | undefined {
  const listings = children(child(compound, 'conceptparts'), 'codepart').flatMap((part) => children(part, 'programlisting'));
  if (listings.length) return codeLines(listings.flatMap((listing) => children(listing, 'codeline')), resolve);
  const initializer = child(compound, 'initializer');
  return initializer && textLines(initializer.kids, resolve);
}
