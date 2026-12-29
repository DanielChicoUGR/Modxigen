import { randomUUID } from 'node:crypto';
import {
  chmodSync, copyFileSync, existsSync, lchownSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync,
  rmSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { UserError } from './errors.ts';

/** Lists the files ModXigen wrote in a folder, so that the next run replaces those and nothing else. */
export const MANIFEST = '.modxigen.json';
const STAGING = '.modxigen-new-';

/** All files below a folder, relative to it, sorted. */
export function listFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .sort();
}

/** Files of an earlier run. A manifest that names something outside the folder is not ours: it is ignored entirely. */
export function readManifest(out: string): string[] {
  try {
    const { files } = JSON.parse(readFileSync(join(out, MANIFEST), 'utf8'));
    const safe = (file: unknown) =>
      typeof file === 'string' && file !== '' && !file.startsWith(sep) && normalize(file) === file && file.split(sep)[0] !== '..';
    return Array.isArray(files) && files.every(safe) ? files : [];
  } catch {
    return [];
  }
}

/** "a/b/c" gives "a/b" and "a". */
function parents(file: string): string[] {
  const found = [];
  for (let at = dirname(file); at !== '.'; at = dirname(at)) found.push(at);
  return found;
}

/** Links count as what they are, not as what they point to. */
const kindOf = (path: string) => {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  return !stat ? 'nothing' : stat.isDirectory() ? 'folder' : 'file';
};

/** New files that would take the place of something ModXigen did not write. */
export function findConflicts(out: string, files: string[], ours: string[]): string[] {
  const known = new Set(ours);
  const conflicts = new Set<string>();
  for (const file of files) {
    // A file or a link where a folder is needed: nothing can exist below it.
    const blocked = parents(file).findLast((parent) => kindOf(join(out, parent)) !== 'folder');
    if (blocked) {
      if (kindOf(join(out, blocked)) === 'file' && !known.has(blocked)) conflicts.add(blocked);
      continue;
    }
    const target = join(out, file);
    const kind = kindOf(target);
    if (kind === 'folder') {
      const inside = listFiles(target);
      if (inside.length === 0 || inside.some((name) => !known.has(join(file, name)))) conflicts.add(file);
    } else if (kind === 'file' && !known.has(file)) conflicts.add(file);
  }
  return [...conflicts];
}

function refuse(out: string, conflicts: string[]): never {
  const shown = conflicts.slice(0, 5).map((file) => `  ${file}`).join('\n');
  const more = conflicts.length > 5 ? `\n  and ${conflicts.length - 5} more` : '';
  throw new UserError(
    `${out} already has files that ModXigen did not write, and the new site would replace them:\n${shown}${more}\n` +
      'Use an empty folder, or remove them first.',
  );
}

/** Checks, before the slow steps, that the output folder can be used. */
export function checkOutput(out: string, isDefault: boolean): void {
  if (!existsSync(out)) {
    // As root in a container this could be created, and the site would be lost with the container.
    if (isDefault) throw new UserError(`The output folder ${out} is not mounted. Add: -v "$PWD/dist:${out}"`);
    try {
      mkdirSync(out);
    } catch (error) {
      throw new UserError(`Cannot create the output folder ${out}: ${(error as Error).message}`);
    }
  }
  if (!statSync(out).isDirectory()) throw new UserError(`The output ${out} is not a folder.`);
  for (const name of readdirSync(out)) {
    // Left by a run that was interrupted.
    if (name.startsWith(STAGING)) rmSync(join(out, name), { recursive: true, force: true });
  }
  try {
    const probe = join(out, STAGING + randomUUID());
    mkdirSync(probe);
    rmdirSync(probe);
  } catch {
    const { uid, gid } = statSync(out);
    throw new UserError(
      `The output folder ${out} is not writable: it belongs to ${uid}:${gid} and this runs as ${process.getuid!()}:${process.getgid!()}.\n` +
        'Docker creates a missing folder as root: run "mkdir -p dist" before, or change its owner.',
    );
  }
  const conflicts = findConflicts(out, ['index.html'], readManifest(out));
  if (conflicts.length) refuse(out, conflicts);
}

/** Owner for the published files: whoever owns the output folder or, if Docker had to create it, the project. */
export function outputOwner(out: string, project: string): { uid: number; gid: number } | undefined {
  if (process.getuid!() !== 0) return undefined;
  const folder = statSync(out);
  const { uid, gid } = folder.uid === 0 ? statSync(project) : folder;
  return { uid, gid };
}

function writeManifest(out: string, files: Iterable<string>, generator: string): void {
  // Written aside and renamed: a half-written manifest would make the whole folder look foreign.
  const temporary = join(out, STAGING + randomUUID());
  writeFileSync(temporary, `${JSON.stringify({ generator, files: [...files] }, null, 1)}\n`);
  renameSync(temporary, join(out, MANIFEST));
}

/**
 * Copies the site next to its destination first, which is the slow part and the one that can fail, and then swaps the
 * files with renames. The output folder itself is usually a mount point, so it cannot be replaced as a whole.
 */
export function publish(site: string, out: string, options: { generator: string; owner?: { uid: number; gid: number } }): void {
  const files = listFiles(site);
  const previous = readManifest(out);
  const conflicts = findConflicts(out, files, previous);
  if (conflicts.length) refuse(out, conflicts);

  const staging = join(out, STAGING + randomUUID());
  try {
    for (const file of files) {
      const target = join(staging, file);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(site, file), target);
      // Copies keep the permissions of the original, which in a project may be read-only for others.
      chmodSync(target, 0o644);
    }
    // From here to the end the manifest names both sites, so an interrupted run can still be replaced by the next one.
    writeManifest(out, new Set([...previous, ...files]), options.generator);

    const current = new Set(files);
    const stale = previous.filter(
      (file) => !current.has(file) && parents(file).every((parent) => kindOf(join(out, parent)) === 'folder'),
    );
    for (const file of stale) rmSync(join(out, file), { force: true });
    removeEmptyFolders(out, stale);
    for (const file of files) {
      mkdirSync(dirname(join(out, file)), { recursive: true });
      renameSync(join(staging, file), join(out, file));
    }
    writeManifest(out, files, options.generator);
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError(`Cannot write the site to ${out}: ${(error as Error).message}`);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  if (options.owner) giveTo(out, files, options.owner);
}

/** Removes the folders that had only stale files, from the inside out. */
function removeEmptyFolders(out: string, stale: string[]): void {
  const folders = new Set(stale.flatMap(parents));
  for (const folder of [...folders].sort((a, b) => b.length - a.length)) {
    if (readdirSync(join(out, folder)).length === 0) rmdirSync(join(out, folder));
  }
}

function giveTo(out: string, files: string[], { uid, gid }: { uid: number; gid: number }): void {
  for (const path of new Set(['.', MANIFEST, ...files, ...files.flatMap(parents)])) lchownSync(join(out, path), uid, gid);
}
