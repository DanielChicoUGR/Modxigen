/** The Doxyfile, and the files it points at: images, diagrams and the logo. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { children, textOf, type El } from './xml';

export class Options {
  private readonly values = new Map<string, string[]>();

  constructor(doxyfile: El) {
    for (const option of children(doxyfile, 'option')) {
      // Doxygen keeps the quotes that a value has in the Doxyfile, also the escaped ones inside it.
      const values = children(option, 'value').map((value) => textOf(value).trim().replace(/^"(.*)"$/s, '$1').replaceAll('\\"', '"'));
      this.values.set(option.attrs.id ?? '', values);
    }
  }

  list(name: string): string[] {
    return this.values.get(name)?.filter(Boolean) ?? [];
  }

  text(name: string): string {
    return this.list(name)[0] ?? '';
  }
}

const isInside = (folder: string, path: string): boolean => `${path}/`.startsWith(folder === '/' ? '/' : `${folder}/`);

/**
 * Doxygen strips the start of the paths only when it is told to. Otherwise they are absolute, and they are cut here at
 * the deepest folder that holds both the Doxyfile and everything that was documented.
 */
export class Paths {
  private readonly root: string | undefined;
  /** The repository of the project. If it is not in one, the folder that ModXigen was started from. */
  readonly repository: string;

  /** `stripped` are the folders of STRIP_FROM_PATH. */
  constructor(private readonly projectDir: string, seen: Iterable<string>, private readonly stripped: string[] = []) {
    const project = resolve(projectDir);
    const absolute = Array.from(seen).filter(isAbsolute);
    if (absolute.length) {
      this.root = absolute.reduce((root, path) => {
        let common = root;
        while (!isInside(common, path)) common = dirname(common);
        return common;
      }, project);
    }
    let repository = project;
    while (repository !== '/' && !existsSync(join(repository, '.git'))) repository = dirname(repository);
    this.repository = repository !== '/' ? repository : isInside(process.cwd(), project) ? process.cwd() : (this.root ?? project);
  }

  /** Path in the repository of a file, `link` steps away from another one if there is a link. Nothing if it is not in it. */
  inRepository(shown: string, link?: string): string | undefined {
    const folders = [this.root ?? this.projectDir, this.projectDir, ...this.stripped.map((folder) => resolve(this.projectDir, folder))];
    const file = folders.map((folder) => join(folder, shown)).find(existsSync) ?? resolve(this.projectDir, shown);
    const path = link === undefined ? file : resolve(dirname(file), link);
    return isInside(this.repository, path) ? relative(this.repository, path) : undefined;
  }

  /** Path as shown in the site, with "/" and without a slash at the end. */
  shown(path: string): string {
    let full = path;
    if (this.root !== undefined && !isAbsolute(path) && existsSync(join(this.projectDir, path))) {
      full = resolve(this.projectDir, path);
    }
    const holds = this.root !== undefined && isInside(this.root, full);
    const inside = holds ? relative(this.root!, full) || basename(this.root!) : full;
    return inside.replace(/\\/g, '/').replace(/^(\.?\/)+|\/+$/g, '');
  }
}

const PICTURE = /\.(a?png|avif|bmp|gif|ico|jpe?g|svg|webp)$/i;

export class Assets {
  private readonly copied = new Map<string, string>();
  private readonly taken = new Set<string>();

  constructor(
    private readonly options: Options,
    private readonly xmlDir: string,
    private readonly projectDir: string,
    private readonly assetsDir: string,
    private readonly repository = projectDir,
  ) {}

  private places(option: string): string[] {
    return this.options.list(option).map((place) => resolve(this.projectDir, place));
  }

  /** Looks for a file where Doxygen would, next to the XML and in the folders of an option, and in others. */
  private find(name: string, option: string, others: string[] = [], accepts = (_: string): boolean => true): string | undefined {
    if (!name) return undefined;
    const places = this.places(option);
    const candidates = [
      join(this.xmlDir, basename(name)),
      ...others.map((folder) => resolve(folder, name)),
      ...places.flatMap((place) => [join(place, name), join(place, basename(name))]),
      ...places.filter((place) => basename(place) === basename(name)),
    ];
    return candidates.find((path) => existsSync(path) && statSync(path).isFile() && accepts(realpathSync(path)));
  }

  logo(): string | undefined {
    return this.find(this.options.text('PROJECT_LOGO'), 'IMAGE_PATH', [this.projectDir]);
  }

  /**
   * An image of the documentation. A comment can name any file, and all of them end up in a public site: only pictures
   * of the project are taken.
   */
  image(name: string): string | undefined {
    const folders = [this.xmlDir, this.repository, ...this.places('IMAGE_PATH')].filter(existsSync).map((folder) => realpathSync(folder));
    return this.find(name, 'IMAGE_PATH', [this.projectDir],
      (path) => PICTURE.test(path) && folders.some((folder) => isInside(folder, path)));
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
