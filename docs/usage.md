# Usage

`modxigen [options]`, or `docker run … modxigen [options]`. The options are in the [README](../README.md#options).

## What it does with your Doxyfile

ModXigen writes a temporary configuration that includes your `Doxyfile` and changes only where and what Doxygen writes:

| Setting | Value | Why |
|---|---|---|
| `GENERATE_XML`, `XML_PROGRAMLISTING` | `YES` | This is what ModXigen reads |
| Other output formats, `GENERATE_TAGFILE` | off | Not needed, and your project may be read-only |
| `STRIP_CODE_COMMENTS` | `NO` | Source pages have a button to show or hide the documentation comments |
| `OUTPUT_DIRECTORY`, `CREATE_SUBDIRS` | a temporary folder, `NO` | Nothing is written in your project |
| `WARN_LOGFILE`, `QUIET` | empty, `YES` | Warnings go to the terminal; progress does not |
| `WARN_AS_ERROR` | `FAIL_ON_WARNINGS` if you set it to anything but `NO` | It still fails, after showing all the warnings |
| `HAVE_DOT`, `DOT_PATH`, `PLANTUML_JAR_PATH` | set | Otherwise Doxygen drops the diagrams from the XML |

Everything else is yours, including `@INCLUDE`, `ALIASES`, `EXTRACT_*`, `EXCLUDE` and `OUTPUT_LANGUAGE`.

Doxygen prints a notice when its own translation to your language is out of date. ModXigen hides it, because it says
nothing about your project and with `WARN_AS_ERROR` it would always fail. Every other message is shown.

## Relative paths

Doxygen resolves relative paths against the folder it is started from. For a `Doxyfile` in another folder this can be that
folder or the root of the project, and the file does not say which. ModXigen takes the first one where the files in
`@INCLUDE` and all the paths in `INPUT` exist, starting with the folder of the `Doxyfile`, and prints it. To decide it
yourself, start in the folder you want:

```sh
docker run --rm -v "$PWD:/src:ro" -v "$PWD/dist:/dist" -w /src/docs modxigen
```

## Environment variables

`$(NAME)` in a `Doxyfile` is read from the environment. Pass the variables with `-e`:

```sh
docker run --rm -e PROJECT_VERSION=1.2.0 -v "$PWD:/src:ro" -v "$PWD/dist:/dist" modxigen
```

## Users and isolation

Without `-u` the container runs as root and gives the site to the owner of the output folder, or to the owner of the
project if Docker had to create that folder. With `-u "$(id -u):$(id -g)"` it runs as you from the start; create `dist`
first, because Docker creates missing folders as root.

It needs no network and writes only to `/tmp` and the output folder, so this works too:

```sh
docker run --rm --network none --read-only --tmpfs /tmp -u "$(id -u):$(id -g)" \
  -v "$PWD:/src:ro" -v "$PWD/dist:/dist" modxigen
```

It reads the project's folder and, for images, the folders in `IMAGE_PATH`. Only pictures that are inside them go to the
site: a comment that names any other file leaves the description of the image.

`/tmp` holds the XML and the whole site while it is built. `--tmpfs` keeps that in memory: for large projects leave out
`--read-only --tmpfs /tmp`.

Memory grows with the project. One with 600 files and 3,000 classes, 4,266 pages, has been built with 1.5 GB
(`--memory 1500m`) in a minute and a half. One with 60 files and 150 types needs less than 500 MB.

## The output folder

`.modxigen.json` in the output folder lists the files ModXigen wrote. The next run replaces them, removes the ones that
no longer exist, and leaves any other file alone. If a new file would replace one that is not in the list, nothing is
written.

The new site is copied completely before the old one is touched, and then swapped with renames. If anything fails
earlier, including Doxygen, the previous site stays as it was.

## modxigen.json

It goes next to the `Doxyfile`. An unknown key or a wrong value is an error.

| Key | Value |
|---|---|
| `site` | Origin the site is served from, without a path: `https://docs.example.com` |
| `base` | Path under that origin: `/my-project/`. Default: `/` |
| `repository` | Web address of the repository. Files link to `<repository>/blob/HEAD/<path>`, the form GitHub uses. The path is the real one, from the folder that has `.git` or, without it, the current folder, whatever `STRIP_FROM_PATH` says |
| `accent` | Main color: `#0a7f5a`, or a CSS color function such as `oklch(0.5 0.1 158)` |
| `links` | Extra links: a list of `{ "label", "href" }`. `href` is a full address, `mailto:` or a path that starts with `/`, which counts from the root of the server and not from `base` |

`--site` and `--base` win over the file.

## Common errors

| Message | What to do |
|---|---|
| `There is no Doxyfile in /src` | Run it from the root of the project, with `-v "$PWD:/src:ro"`, or pass `--doxyfile` |
| `The output folder /dist is not mounted` | Add `-v "$PWD/dist:/dist"` |
| `The output folder /dist is not writable` | Docker created `dist` as root: remove it and run `mkdir -p dist` |
| `Doxygen found nothing to document` | Check `INPUT`, `FILE_PATTERNS`, `RECURSIVE` and the folder that relative paths start from |
| `Doxygen reported the problems above…` | Fix them, or pass `--allow-warnings` |
| `… was stopped, probably for lack of memory`, or exit code 137 without a message | Give Docker more memory, or leave out `--memory` and `--tmpfs` |

## What Doxygen does not say

- Links to other projects through `TAGFILES` are not made: the names stay as text.
- The `where` constraints of C# are only in the source code, because the XML does not have them.
