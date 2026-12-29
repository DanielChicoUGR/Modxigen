/** The Doxyfile, and the files it points at: images, diagrams and the logo. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { children, textOf, type El } from './xml';

export class Options {
  private readonly values = new Map<string, string[]>();

  constructor(doxyfile: El) {
    for (const option of children(doxyfile, 'option')) {
      this.values.set(option.attrs.id ?? '', children(option, 'value').map((value) => textOf(value).trim()));
    }
  }

  list(name: string): string[] {
    return this.values.get(name)?.filter(Boolean) ?? [];
  }

  /** Doxygen keeps the quotes that a value has in the Doxyfile, also the escaped ones inside it. */
  text(name: string): string {
    return (this.list(name)[0] ?? '').replace(/^"(.*)"$/s, '$1').replaceAll('\\"', '"');
  }
}

/**
 * Doxygen strips the start of the paths only when it is told to. Otherwise they are absolute, and they are cut here at
 * the deepest folder that holds both the Doxyfile and everything that was documented.
 */
export class Paths {
  private readonly root: string | undefined;

  constructor(private readonly projectDir: string, seen: Iterable<string>) {
    const absolute = Array.from(seen).filter(isAbsolute);
    if (!absolute.length) return;
    this.root = absolute.reduce((root, path) => {
      let common = root;
      while (common !== '/' && !`${path}/`.startsWith(`${common}/`)) common = dirname(common);
      return common;
    }, resolve(projectDir));
  }

  /** Path as shown in the site, with "/" and without a slash at the end. */
  shown(path: string): string {
    let full = path;
    if (this.root !== undefined && !isAbsolute(path) && existsSync(join(this.projectDir, path))) {
      full = resolve(this.projectDir, path);
    }
    const holds = this.root !== undefined && `${full}/`.startsWith(this.root === '/' ? '/' : `${this.root}/`);
    const inside = holds ? relative(this.root!, full) || basename(this.root!) : full;
    return inside.replace(/\\/g, '/').replace(/^(\.?\/)+|\/+$/g, '');
  }
}

export class Assets {
  private readonly copied = new Map<string, string>();
  private readonly taken = new Set<string>();

  constructor(
    private readonly options: Options,
    private readonly xmlDir: string,
    private readonly projectDir: string,
    private readonly assetsDir: string,
  ) {}

  /** Looks for a file where Doxygen would: next to the XML, in the project, and in the folders of an option. */
  find(name: string, option: string): string | undefined {
    if (!name) return undefined;
    const places = this.options.list(option).map((place) => resolve(this.projectDir, place));
    const candidates = [
      join(this.xmlDir, basename(name)),
      resolve(this.projectDir, name),
      ...places.flatMap((place) => [join(place, name), join(place, basename(name))]),
      ...places.filter((place) => basename(place) === basename(name)),
    ];
    return candidates.find((path) => existsSync(path) && statSync(path).isFile());
  }

  read(name: string, option: string): string | undefined {
    const path = this.find(name, option);
    return path && readFileSync(path, 'utf8');
  }

  /** Copies a file and returns its name in the assets folder. Two files called the same get different names. */
  copy(path: string): string {
    const known = this.copied.get(path);
    if (known) return known;
    const extension = extname(path);
    const stem = basename(path, extension).replace(/[^\p{L}\p{N}_.-]+/gu, '-');
    let name = `${stem}${extension}`;
    for (let n = 2; this.taken.has(name.toLowerCase()); n++) name = `${stem}-${n}${extension}`;
    this.taken.add(name.toLowerCase());
    this.copied.set(path, name);
    mkdirSync(this.assetsDir, { recursive: true });
    copyFileSync(path, join(this.assetsDir, name));
    return name;
  }
}
