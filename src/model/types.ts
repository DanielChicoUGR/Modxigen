/**
 * The contract between the Doxygen reader (src/doxygen) and the site (src/pages, src/components).
 *
 * The reader turns a folder of Doxygen XML into one `Site`. The site only ever sees this model, never XML.
 * Every value is plain JSON. URLs are root-relative, start with "/", end with "/" (or "/#anchor"), and do NOT
 * include the deployment base: the site adds it with `href()` from src/lib/url.ts.
 */

/** Doxygen's own identifier (`refid`), e.g. "classtempo_1_1Scheduler_1a2efa…". Stable for a given signature. */
export type Id = string;

// ---------- Rich text ----------

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code' | 'em' | 'strong' | 'del' | 'u' | 'sub' | 'sup' | 'small'; c: Inline[] }
  /** Link to something documented here. `id` is always a key of `Site.urls`; unresolved refs become plain text. */
  | { t: 'ref'; id: Id; c: Inline[] }
  /** Web address or, for a file of the project that is not documented, its path in the repository, encoded: "scripts/run.sh". */
  | { t: 'link'; href: string; c: Inline[] }
  /** `caption` is the text the author wants to see under the image; `alt` repeats it if there is nothing better. */
  | { t: 'image'; src: string; alt: string; width?: string; height?: string; caption?: string }
  | { t: 'math'; tex: string; display: boolean }
  | { t: 'anchor'; id: string }
  | { t: 'br' };

export type Block =
  | { t: 'para'; c: Inline[] }
  | { t: 'heading'; level: 2 | 3 | 4 | 5 | 6; id: string; c: Inline[] }
  | { t: 'list'; ordered: boolean; start?: number; items: ListItem[] }
  | { t: 'terms'; items: { term: Inline[]; body: Block[] }[] }
  | { t: 'table'; caption?: Inline[]; rows: TableCell[][] }
  /** `lines` is already highlighted when Doxygen knows the language; otherwise every line is one plain span. */
  | { t: 'codeblock'; lang: string; title?: string; highlighted: boolean; lines: CodeLine[] }
  | { t: 'diagram'; engine: 'dot' | 'plantuml' | 'mermaid' | 'msc'; source: string; caption?: string }
  | { t: 'note'; kind: NoteKind; title?: Inline[]; body: Block[] }
  | { t: 'quote'; body: Block[] }
  | { t: 'details'; summary: Inline[]; body: Block[] }
  /** Raw HTML from \htmlonly. Trusted: it comes from the documented project. */
  | { t: 'html'; html: string }
  | { t: 'rule' };

export type NoteKind =
  | 'note' | 'warning' | 'attention' | 'important' | 'remark' | 'todo' | 'bug' | 'test' | 'deprecated' | 'custom';

export interface ListItem { checked?: boolean; body: Block[] }

export interface TableCell {
  header: boolean;
  align?: 'left' | 'center' | 'right';
  colspan?: number;
  rowspan?: number;
  body: Block[];
}

// ---------- Code ----------

/** Doxygen's own token classes, renamed. Undefined means plain text. */
export type TokenClass = 'comment' | 'keyword' | 'type' | 'flow' | 'preprocessor' | 'string' | 'char' | 'number';

export interface CodeSpan { s: string; k?: TokenClass; ref?: Id }

export interface CodeLine {
  /** 1-based number in the original file; absent in documentation snippets. */
  n?: number;
  spans: CodeSpan[];
}

// ---------- Documentation of one entity ----------

export interface Doc {
  brief: Inline[];
  /** Long description, with notes in the place the author wrote them. The structured sections below are NOT in it. */
  body: Block[];
  tparams: ParamDoc[];
  params: ParamDoc[];
  returns: Block[];
  retvals: ParamDoc[];
  throws: ParamDoc[];
  pre: Block[][];
  post: Block[][];
  invariant: Block[][];
  see: Block[][];
  since: Block[];
  /** @author, @version, @date, @copyright and custom @par, in order. */
  other: { title: Inline[]; body: Block[] }[];
}

/** `id`: what `name` refers to, for exceptions documented here. */
export interface ParamDoc { name: string; id?: Id; direction?: 'in' | 'out' | 'inout'; type?: Inline[]; body: Block[] }

// ---------- Entities ----------

export interface Location { file: string; line: number; bodyFile?: string; bodyStart?: number }

export type Access = 'public' | 'protected' | 'private' | 'package';

export type CompoundKind =
  | 'class' | 'struct' | 'union' | 'interface' | 'concept' | 'enum' | 'exception' | 'protocol' | 'category'
  | 'service' | 'singleton' | 'module' | 'type' | 'namespace' | 'file' | 'dir' | 'group' | 'page' | 'example';

/** `after` is what a declaration has behind the name: "[4]", or ")(int)" when the type is "void(*". */
export interface Param { type: Inline[]; name: string; after?: Inline[]; default?: Inline[]; brief?: Inline[] }

export interface BaseRef { id?: Id; name: string; access: Access; virtual: boolean }

export interface Compound {
  id: Id;
  kind: CompoundKind;
  /** Fully qualified, e.g. "tempo::Scheduler". For files, the project-relative path. For pages, the page name. */
  name: string;
  /** What a person calls it: last component, file name or page title. */
  title: string;
  url: string;
  language: string;
  doc: Doc;
  location?: Location;
  /** Path of a file in the repository, which may not be the one that is shown. */
  inRepository?: string;
  access: Access;
  /** "final", "abstract", "inline", "export"… */
  modifiers: string[];
  template?: Param[];
  /** C++20 constraint that follows the template parameters, without the word "requires". */
  requires?: Inline[];
  bases: BaseRef[];
  derived: BaseRef[];
  /** Containing compound (class, namespace, dir or parent page). */
  parent?: Id;
  sections: Section[];
  /** Compounds nested in this one, in source order. */
  inner: { classes: Id[]; namespaces: Id[]; files: Id[]; dirs: Id[]; groups: Id[]; pages: Id[]; concepts: Id[] };
  includes: { name: string; id?: Id; local: boolean }[];
  includedBy: { name: string; id?: Id; local: boolean }[];
  graphs: Partial<Record<GraphKind, Graph>>;
  /** Headings for the "on this page" outline of guide pages. */
  outline: { id: string; level: number; text: string }[];
  /** Constraint expression of a concept. */
  initializer?: CodeLine[];
  anonymous: boolean;
}

export interface Section {
  kind: 'functions' | 'variables' | 'types' | 'enums' | 'macros' | 'friends' | 'related' | 'properties' | 'events' | 'signals' | 'slots' | 'custom';
  /** Only for author-made groups (@name); standard sections get a localized title in the UI. */
  title?: string;
  description?: Block[];
  access: Access;
  static: boolean;
  members: Member[];
}

export type MemberKind =
  | 'function' | 'variable' | 'typedef' | 'enum' | 'define' | 'friend' | 'property' | 'event' | 'signal' | 'slot' | 'other';

export interface Member {
  id: Id;
  kind: MemberKind;
  name: string;
  qualified: string;
  /** Page where it is documented in full, plus its anchor. */
  url: string;
  /** Element id inside that page: short, readable and unique there (e.g. "lookup", "lookup-2"). */
  anchor: string;
  /** Compound whose page documents it. */
  owner: Id;
  doc: Doc;
  type: Inline[];
  template?: Param[];
  params: Param[];
  /** Everything after the closing parenthesis: "const noexcept override". */
  suffix: string;
  /** "static", "constexpr", "virtual", "explicit", "inline", "nodiscard", "= delete"… for badges. */
  modifiers: string[];
  access: Access;
  initializer?: Inline[];
  enumValues: { id: Id; anchor: string; name: string; initializer?: string; doc: Doc }[];
  /** Enum class / underlying type. */
  strong?: boolean;
  location?: Location;
  reimplements: Id[];
  reimplementedBy: Id[];
  references: Id[];
  referencedBy: Id[];
}

export type GraphKind = 'includes' | 'includedBy' | 'inheritance' | 'collaboration';

export interface Graph {
  root: string;
  nodes: { key: string; label: string; id?: Id }[];
  edges: { from: string; to: string; relation: string; label?: string }[];
}

export interface SourceFile {
  /** Id of the `file` compound. */
  id: Id;
  path: string;
  /** "/source/<path>/". Line anchors are "L<n>". */
  url: string;
  language: string;
  lines: CodeLine[];
  /** What is defined here, in order. A line can define several things: the first is the outermost. */
  defines: { id: Id; line: number }[];
}

// ---------- The whole site ----------

export interface Site {
  project: {
    name: string;
    number: string;
    brief: string;
    /** File name under /assets/, already copied by the reader. */
    logo?: string;
    /** BCP 47: "es", "en"… from OUTPUT_LANGUAGE. */
    lang: string;
  };
  /** Compounds by id, every kind. */
  compounds: Record<Id, Compound>;
  /** Source listings by file compound id. */
  sources: Record<Id, SourceFile>;
  /** Every linkable id (compounds, members, enum values, sections) to its URL. */
  urls: Record<Id, string>;
  /** Text shown for an id when a link needs a label ("tempo::Scheduler::run_for"). */
  names: Record<Id, string>;
  /** Page used as home (USE_MDFILE_AS_MAINPAGE or \mainpage), if any. */
  home?: Id;
  /** Compounds without a parent, by kind, in natural order. */
  roots: { classes: Id[]; namespaces: Id[]; dirs: Id[]; files: Id[]; groups: Id[]; pages: Id[]; concepts: Id[]; examples: Id[] };
  stats: { files: number; lines: number; types: number; functions: number };
  generator: { doxygen: string; modxigen: string };
}
