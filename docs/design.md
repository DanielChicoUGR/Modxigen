# Design

## Idea: the listing

Programs used to be read on listing paper: wide sheets with pale bars and a column of line numbers. ModXigen keeps the
two things that made it work and drops the nostalgia.

- **One gutter.** Line numbers sit at the same x on source pages and next to every documented member, where they link to
  the code. Going to the source and back does not move your eye.
- **Bars instead of lines and boxes.** Source has bars three lines high. Indexes and tables alternate by row. A
  declaration sits on one bar that runs the full width of the column. There are no cards.

The project's name and logo come first. ModXigen appears once, in the footer.

## Type

| Font | Use |
|---|---|
| Schibsted Grotesk, 400 to 900 | Prose, interface, headings |
| Reddit Mono, 200 to 900 | Identifiers, signatures, source, trees of code. Narrow, so more of a signature fits on a line |

Both are under the SIL Open Font License, variable, and served from `/fonts/` as Latin and Latin Extended subsets. A page
in Spanish or English loads two or three files, 80 to 130 KB. Other scripts use the system font.

Body text is 16px, interface and facts 14px, never under 13px. Lines of prose stop at `--measure` (43rem). Code, tables and
indexes use the whole column. Titles of symbols are in the code font: scope in regular grey, name in bold.

## Color

`src/styles/tokens.css` holds every color as `light-dark(light, dark)`. Hue comes from `--accent`, lightness is fixed in the
file, so any accent a project chooses keeps the contrast: AA for text on page, bars and marks, 3:1 for control edges.

| Token | Role |
|---|---|
| `--page`, `--band`, `--band-strong`, `--raised` | Paper, bars, current item and hover, fields and popups |
| `--ink`, `--ink-2`, `--ink-3` | Text, secondary text, quiet text (still AA) |
| `--link`, `--fill` + `--on-fill` | Accent as text; accent as a filled button |
| `--edge`, `--line` | Edge of a control; hairline |
| `--mark` | Yellow: only what the reader was sent to (target line, target member, search hit) |
| `--info`, `--caution`, `--danger` + `-ground` | Notes |
| `--code-*` | One per `TokenClass`; classes `.tok-<class>` |
| `--diagram-*` | Node, root node, external node, edge, and edges for protected, private and template relations |

Space: `--s1` to `--s8` (4, 8, 12, 16, 24, 32, 48, 72px). Radius: 3px on controls, none on bars.

## States

- Link: accent text with a thin underline, thicker on hover. Inside code it keeps its token color and only gets the underline.
- Current page or section: `--band-strong` ground. Target of a link: `--mark` ground.
- Focus: 2px outline in the accent, 2px away. Never removed.
- High contrast themes (`forced-colors`) drop every ground: what is current, chosen or marked gets an outline there.
- Public members carry no mark. Protected and private ones do, with a word.
- Kinds are marks made from C++ punctuation, in one color: `{}` types, `()` functions, `::` namespaces, `#` macros, `=` aliases.

## Do and don't

- Do put the number, the name and the promise of a member in that order, always at the same x.
- Do let tables and code scroll inside themselves; the page never scrolls sideways.
- Don't add cards, colored pills, shadows on content, gradients, capitals with tracking or decorative lines.
- Don't use the accent for anything that is not a link, the main action or the current position.

## Building pages

### `src/layouts/Docs.astro`

| Prop | Type | |
|---|---|---|
| `title` | string | Without the project name |
| `description` | string? | For search engines and link previews |
| `frame` | `Frame` | Same on every page: project, generator, sections, accent, repository, links |
| `section` | string? | Id of the current section in `frame.sections` |
| `crumbs` | `Crumb[]?` | Last one is the page itself, without `url`. `code: true` for identifiers |
| `outline` | `OutlineItem[]?` | In page order. `level` 2 to 6, `code: true` for identifiers. No items: no column |

| Slot | |
|---|---|
| default | Content of `<main>` |
| `nav` | Left column, usually `SiteNav`. A drawer under 1024px. Without it there is no column |
| `outline` | Extra content under the outline. A drawer under 1280px |
| `search` | Search dialog, at the end of `<body>`. It opens on click of any `[data-search-open]` and owns the `/` key |
| `head` | Extra tags in `<head>` |

`Base.astro` is the bare document (`title`, `description`, `frame`; slots `head` and default). It needs an element with
`id="page--content"` for the skip link. Types are in `src/components/shell/types.ts`.

Call `setLanguage(site.project.lang)` where the model is loaded, before any `t()`. Every root-relative URL goes through `href()`.

### Components (`src/components/ui`)

| Component | Props |
|---|---|
| `Icon` | `name`, `size?`, `label?` |
| `Kind` | `kind`, `label?` (write the word), `size?` |
| `AccessMark` | `access`, `label?`. Empty for public |
| `Name` | `text`. Lets long identifiers and paths break at sensible places |
| `CopyButton` | one of `from` (id of the `<code>` of a listing) or `link` (id of an anchor) |
| `Note` | `kind`, `title?`; slots default and `title` |

The marks of the kinds are in `marks.ts`. Every list of things that have a page is an `IndexRows`
(`src/components/browse`).

### Shared classes (`src/styles`)

Content starts at the text line. `.band-row` makes an element reach across the gutter and to the edge of the column.

- `.prose`: rich text. Add `.prose-wide` when code and tables may be wider than the text. Tables go in
  `<div class="table-box" tabindex="0">`.
- `.page-head` with `.page-title` (`.is-code`, `.scope`), `.page-facts` (one row of facts) and `.lead`.
- `.section` and `.section-head` (an `h2` and an optional count).
- `.rows` > `.row` > `.row-mark`, `.row-name`, `.row-text`: an index. Give `.rows` also `.band-row`.
- A member. Two columns appear by themselves when there is room:

```html
<article class="member" id="lookup">
  <header class="member-line band-row">
    <a class="member-number" href="/source/…/#L142" aria-label="…">142</a>
    <h3 class="member-name">lookup</h3>
    <div class="member-tools"><!-- AccessMark, CopyButton --></div>
    <div class="signature code-links"><code>… <span class="name">lookup</span>(…)</code></div>
  </header>
  <div class="member-body">
    <div class="prose"><p class="brief">…</p>…</div>
    <div class="facts">
      <section class="fact"><h4>Parameters</h4><dl><dt>key</dt><dd>…</dd></dl></section>
    </div>
  </div>
</article>
```

- A signature has one `<code>` per line; continuation lines hang four characters in.
- A listing. Lines are blocks, so there must be **no whitespace between them**. The number comes from CSS (`data-n`) and is never copied.
  Tab stops at one number: the arrows move from it, Enter marks the line and Shift+Enter marks up to it.
  `.line-doc` marks lines that define something documented. For snippets add `data-snippet`, leave the numbers out and
  end each line with a line break, inside its `<span>`.

```html
<div class="listing-box band-row">
  <pre class="listing" tabindex="0"><code><span class="line" id="L42"><a class="line-number" href="#L42" data-n="42" tabindex="-1"></a><a class="line-doc" href="/api/…" aria-label="…"><!-- Icon reference --></a><span class="tok-keyword">class</span> …</span></code></pre>
</div>
```

Things that need JavaScript get `data-needs-js` and disappear without it. Things the text search should not read, such as
signatures, line numbers and indexes, get `data-pagefind-ignore`.
