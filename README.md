# ModXigen

*[Español](README.es.md)*

ModXigen turns any project that already uses [Doxygen](https://www.doxygen.nl) into a modern documentation website. It
reads the same comments and the same `Doxyfile`; you do not change anything. The result is a folder of static files that
you can publish anywhere.

- Home page, file tree, API reference and guides, with the source code linked to its documentation.
- Search, light and dark themes, and diagrams drawn when the site is built. No server, no CDN, no tracking.
- Interface in English or Spanish, chosen by `OUTPUT_LANGUAGE` in your `Doxyfile`.

Doxygen still does the parsing. ModXigen runs it unmodified, reads its XML output and replaces the pages.

## Start

You need Docker. There is no published image: you build it once.

```sh
git clone --branch main https://github.com/DanielChicoUGR/Modxigen.git
docker build -t modxigen Modxigen
```

Then, from the root of a project with a `Doxyfile`:

```sh
mkdir -p dist
docker run --rm -v "$PWD:/src:ro" -v "$PWD/dist:/dist" modxigen
```

The site is in `dist/`. It has to be served over HTTP, for example with `python3 -m http.server -d dist`.

Your project is mounted read-only. The files in `dist/` belong to you, not to root. ModXigen only replaces files that it
wrote itself: if `dist/` has other files in the way, it stops and says which.

## In your build

Fix the version with a commit of ModXigen, in a `Makefile` for example:

```make
MODXIGEN_COMMIT := <commit>

third_party/modxigen:
	git clone --branch main https://github.com/DanielChicoUGR/Modxigen.git $@
	git -C $@ checkout $(MODXIGEN_COMMIT)

.PHONY: docs
docs: third_party/modxigen
	docker build -q -t modxigen third_party/modxigen
	mkdir -p dist
	docker run --rm -v "$(CURDIR):/src:ro" -v "$(CURDIR)/dist:/dist" modxigen
```

To change the version, change the commit and remove the folder. Add `third_party/modxigen` to your `.gitignore`. If your
`Doxyfile` has `INPUT = .`, add `third_party` to `EXCLUDE`, or ModXigen will be documented too.

It can also be a git submodule (`git submodule add -b main …`), but only of a repository that uses SHA-256 like this one,
created with `git init --object-format=sha256`. In a SHA-1 repository, the usual kind, git refuses to add it.

## In CI

GitHub Pages, with *Settings → Pages → Source* set to *GitHub Actions*:

```yaml
name: Documentation
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  docs:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deploy.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - run: |
          git clone --branch main https://github.com/DanielChicoUGR/Modxigen.git /tmp/modxigen
          git -C /tmp/modxigen checkout <commit>
          docker build -t modxigen /tmp/modxigen
      - run: |
          mkdir -p dist
          docker run --rm -v "$PWD:/src:ro" -v "$PWD/dist:/dist" modxigen \
            --site "https://${{ github.repository_owner }}.github.io" \
            --base "/${{ github.event.repository.name }}/"
      - uses: actions/upload-pages-artifact@v5
        with:
          path: dist
      - id: deploy
        uses: actions/deploy-pages@v5
```

## Options

| Option | Meaning |
|---|---|
| `--doxyfile <file>` | Doxyfile to use. Default: `Doxyfile` in the current folder |
| `--out <folder>` | Where to write the site. Default: `/dist` |
| `--base <path>` | Path the site is served from, such as `/my-project/` |
| `--site <url>` | Address the site is served from, such as `https://docs.example.com` |
| `--allow-warnings` | Publish even if the Doxyfile sets `WARN_AS_ERROR` and there are warnings |

Doxygen's warnings are always shown. If your `Doxyfile` sets `WARN_AS_ERROR`, they make ModXigen fail without publishing.

What Doxygen cannot say goes in an optional `modxigen.json` next to the `Doxyfile`:

```json
{
  "site": "https://docs.example.com",
  "base": "/my-project/",
  "repository": "https://github.com/me/my-project",
  "accent": "#0a7f5a",
  "links": [{ "label": "Blog", "href": "https://example.com/blog" }]
}
```

Every key is optional. [docs/usage.md](docs/usage.md) has the details: paths, environment variables, users and errors.

## Limits

- Doxygen's own look is not used: `HTML_*` settings, custom headers, style sheets and `LAYOUT_FILE` have no effect.
- Page addresses are different from the ones in Doxygen's HTML, so old links to it will not work.
- Doxygen runs inside the container. It only sees the mounted folder, and programs named in `INPUT_FILTER` or
  `FILE_VERSION_FILTER` have to exist in the image.
- A `Doxyfile.in` with `@VARIABLES@` has to be processed by your build system first.
- Graphviz diagrams are drawn. PlantUML, Mermaid and Mscgen diagrams are shown as their source.
- The image has been tested on x86-64 only.

## Development

[docs/architecture.md](docs/architecture.md) explains the parts. With [Bun](https://bun.sh), Doxygen and Graphviz installed:

```sh
bun install
bun test
bun bin/modxigen.ts --doxyfile tests/fixture/Doxyfile --out dist
bun run check:site dist   # broken links, repeated ids and the like
```

Without them, build the image and try your changes on a project by mounting the code over it:
`-v "$PWD/src:/app/src:ro"`.

## License

[MIT](LICENSE). The image also contains Doxygen, which is GPL-2.0 and runs as a separate, unmodified program, and other
packages from Alpine Linux and npm with their own licenses.
