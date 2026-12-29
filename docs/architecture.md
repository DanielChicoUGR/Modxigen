# Architecture

ModXigen does not fork Doxygen. Doxygen parses the code; ModXigen replaces everything a reader sees.

```
Doxyfile + sources ──doxygen──▶ XML ──src/doxygen──▶ Site (JSON) ──astro build──▶ HTML ──pagefind──▶ dist/
```

| Part | Where | Job |
|---|---|---|
| Command | `bin/modxigen.ts`, `src/cli/` | Runs the steps above, reports errors, writes the output folder |
| Reader | `src/doxygen/` | Doxygen XML to the model. The only code that knows about XML |
| Model | `src/model/types.ts` | The contract. Plain JSON |
| Site | `src/pages/`, `src/components/`, `src/layouts/`, `src/styles/` | Astro pages. The only input is the model |
| Interface texts | `src/i18n/` | English and Spanish |
| Fixture | `tests/fixture/` | Small C++ project that uses every supported command |

## Routes

| URL | Content |
|---|---|
| `/` | Home: main page of the project and ways in |
| `/guide/`, `/guide/<slug>/` | Markdown and `\page` pages |
| `/files/`, `/files/<path>/` | File tree; documentation of a file or folder |
| `/source/<path>/` | Source code. Lines are `#L42` |
| `/api/` | Index of types and namespaces |
| `/api/<qualified name>/` | Class, struct, union, concept, namespace. `::` becomes `/`, templates are slugged |
| `/groups/`, `/groups/<slug>/` | `\defgroup` modules |
| `/examples/`, `/examples/<slug>/` | `\example` |
| `/404.html` | Not found |
| `/symbols.json` | Names and addresses of every symbol, for the search |

A section the project does not use has no pages and no link.

Addresses come from names, so they are readable and stay the same between builds. They are unique even on disks that
ignore case: the reader adds a suffix when two would collide.

## Configuration

Everything Doxygen already knows comes from the project's `Doxyfile`. Only what Doxygen cannot say goes in an optional
`modxigen.json` next to it: `{ "site", "base", "repository", "accent", "links": [{ "label", "href" }] }`.

## Tests

| Command | Checks |
|---|---|
| `bun test` | The command, the reader against the fixture, and the pieces of the site with logic of their own |
| `bun run check:site <folder> [--base <path>]` | A finished site: every internal address and fragment exists, no repeated ids, one `h1` and a language per page, no link without a name, nothing loaded from another host |

## Rules

- Bun runs the TypeScript as it is. There is no `tsc`, no `astro check` and no compile step to configure.
- The site never needs a server, an API or a CDN: fonts and scripts ship in `dist/`.
- Pages work without JavaScript. Search, theme switch and diagram zoom are enhancements.
- Interface strings live in `src/i18n/` (`es`, `en`); other languages fall back to English.
- Diagrams are SVG made at build time by Graphviz, colored with the site's CSS variables.
