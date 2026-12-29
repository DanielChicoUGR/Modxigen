import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { UserError } from './errors.ts';
import { run } from './run.ts';

/** Settings that differ from Doxygen's defaults, with includes and environment variables already resolved. */
export type Settings = Map<string, string[]>;

export interface Doxyfile {
  path: string;
  /** Folder its relative paths start from. */
  folder: string;
  settings: Settings;
}

const NAMES = ['Doxyfile', 'doxyfile'];
const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

/** The same names Doxygen looks for by itself. */
export function findDoxyfile(cwd: string, given?: string): string {
  if (given) {
    const path = resolve(cwd, given);
    if (!isFile(path)) throw new UserError(`There is no Doxyfile at ${path}.`);
    return path;
  }
  const here = NAMES.map((name) => join(cwd, name)).find(isFile);
  if (here) return here;

  const below = existsSync(cwd)
    ? readdirSync(cwd, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => NAMES.map((name) => join(entry.name, name)))
        .find((path) => isFile(join(cwd, path)))
    : undefined;
  throw new UserError(
    below
      ? `There is no Doxyfile in ${cwd}, but there is one in ${below}. Add: --doxyfile ${below}`
      : `There is no Doxyfile in ${cwd}. Run this from the root of a project that uses Doxygen, or pass --doxyfile <file>.\n` +
        'With Docker, the project has to be mounted: -v "$PWD:/src:ro"',
  );
}

/** Reads the output of `doxygen -x`: "NAME = value", quoted if needed, with a backslash before each further line. */
export function parseSettings(text: string): Settings {
  const settings: Settings = new Map();
  const joined = text.replace(/\\\r?\n/g, ' ');
  for (const line of joined.split('\n')) {
    const match = /^([A-Z][A-Z\d_]*)\s*=(.*)$/.exec(line);
    if (!match) continue;
    const values = match[2]!.match(/"(\\.|[^"\\])*"|[^\s"]+/g) ?? [];
    settings.set(match[1]!, values.map((value) => (value.startsWith('"') ? value.slice(1, -1).replace(/\\(["\\])/g, '$1') : value)));
  }
  return settings;
}

/**
 * Doxygen resolves relative paths against the folder it is started from, and a Doxyfile does not say which one that is.
 * It is either the Doxyfile's own folder or the current one: take the first where the includes and every INPUT exist.
 */
export async function readDoxyfile(path: string, cwd: string): Promise<Doxyfile> {
  const read: Doxyfile[] = [];
  let failure = '';
  for (const folder of new Set([dirname(path), cwd])) {
    const { code, stdout, stderr } = await run(['doxygen', '-x', path], { cwd: folder });
    if (code !== 0) {
      failure ||= stderr.trim();
      continue;
    }
    const candidate = { path, folder, settings: parseSettings(stdout) };
    if ((candidate.settings.get('INPUT') ?? []).every((input) => existsSync(resolve(folder, input)))) return candidate;
    read.push(candidate);
  }
  if (!read[0]) throw new UserError(`Doxygen cannot read ${path}:\n${failure}`);
  return read[0];
}

/** Whether the project asked Doxygen to fail on warnings. */
export const failsOnWarnings = (settings: Settings) => !/^(NO|FALSE|0)$/i.test(settings.get('WARN_AS_ERROR')?.[0] ?? 'NO');

/** A Doxyfile that includes the project's and changes only what is written and where. */
export function overrideText(options: { doxyfile: string; outDir: string; plantumlJar: string; strict: boolean }): string {
  const quote = (path: string) => `"${path.replace(/"/g, '\\"')}"`;
  const off = [
    'HTML', 'LATEX', 'RTF', 'MAN', 'DOCBOOK', 'AUTOGEN_DEF', 'SQLITE3', 'PERLMOD',
  ].map((name) => `GENERATE_${name} = NO`);
  return [
    `@INCLUDE = ${quote(options.doxyfile)}`,
    `OUTPUT_DIRECTORY = ${quote(options.outDir)}`,
    'CREATE_SUBDIRS = NO',
    'GENERATE_XML = YES',
    'XML_OUTPUT = xml',
    'XML_PROGRAMLISTING = YES',
    // The source pages show the real file. The reader of the site can hide its comments.
    'STRIP_CODE_COMMENTS = NO',
    ...off,
    // The project may be read-only: nothing is written there.
    'GENERATE_TAGFILE =',
    // Empty means standard error.
    'WARN_LOGFILE =',
    'QUIET = YES',
    // FAIL_ON_WARNINGS fails like YES, but after reporting every warning and not only the first one.
    `WARN_AS_ERROR = ${options.strict ? 'FAIL_ON_WARNINGS' : 'NO'}`,
    // Without dot and a PlantUML jar Doxygen drops those diagrams. For XML it runs neither: an empty jar is enough.
    'HAVE_DOT = YES',
    'DOT_PATH =',
    `PLANTUML_JAR_PATH = ${quote(options.plantumlJar)}`,
    '',
  ].join('\n');
}

/**
 * Doxygen says that some of its own translations are out of date, which is not a problem of the project and would fail
 * every project with WARN_AS_ERROR. The language cannot be changed to avoid it: \~spanish text would disappear.
 */
export function withoutLanguageNotice(messages: string): string {
  return messages.replace(/^warning: The selected output language "[^"\n]*" has not been updated\nsince release [^\n]*\n+/gm, '');
}
