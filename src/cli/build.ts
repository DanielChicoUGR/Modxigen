import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Site } from '../model/types.ts';
import type { Options } from './args.ts';
import { loadConfig } from './config.ts';
import { failsOnWarnings, findDoxyfile, overrideText, readDoxyfile, withoutLanguageNotice } from './doxyfile.ts';
import type { Doxyfile } from './doxyfile.ts';
import { UserError } from './errors.ts';
import { checkOutput, listFiles, outputOwner, publish } from './publish.ts';
import { run } from './run.ts';

const app = fileURLToPath(new URL('../..', import.meta.url));

/** Everything the steps write before publishing. */
interface Work { root: string; data: string; config: string; public: string; html: string }

/** Runs all the steps, from the Doxyfile to the published folder. */
export async function build(options: Options, version: string): Promise<void> {
  const started = performance.now();
  const cwd = process.cwd();
  const doxyfilePath = findDoxyfile(cwd, options.doxyfile);
  const config = loadConfig(dirname(doxyfilePath), { site: options.site, base: options.base });
  // The image sets MODXIGEN_OUT to the folder that has to be mounted.
  const mount = options.out === undefined ? process.env.MODXIGEN_OUT : undefined;
  const out = resolve(cwd, options.out ?? mount ?? 'dist');
  checkOutput(out, mount !== undefined);
  const doxyfile = await readDoxyfile(doxyfilePath, cwd);

  const root = mkdtempSync(join(tmpdir(), 'modxigen-'));
  process.once('exit', () => rmSync(root, { recursive: true, force: true }));
  const work: Work = {
    root,
    data: join(root, 'site.json'),
    config: join(root, 'config.json'),
    public: join(root, 'public'),
    html: join(root, 'html'),
  };

  console.log(`Reading the code with Doxygen (${doxyfile.path}, paths from ${doxyfile.folder})`);
  const xmlDir = await runDoxygen(doxyfile, work, options.allowWarnings);

  const own = join(app, 'public');
  if (existsSync(own)) cpSync(own, work.public, { recursive: true });
  const assetsDir = join(work.public, 'assets');
  mkdirSync(assetsDir, { recursive: true });
  // From the current folder, which may be the root of the project.
  const summary = await runTool('Reading the XML', ['src/cli/read-xml.ts', xmlDir, doxyfile.folder, assetsDir, version, work.data], work, cwd);
  const site = JSON.parse(summary) as { name: string; compounds: number; stats: Site['stats'] };
  if (site.compounds === 0) {
    throw new UserError(
      `Doxygen found nothing to document. Check INPUT, FILE_PATTERNS and RECURSIVE in ${doxyfile.path}; ` +
        `relative paths start from ${doxyfile.folder}.`,
    );
  }
  writeFileSync(work.config, JSON.stringify(config));

  console.log('Building the pages');
  // Astro runs its server code from the output folder, which has to be below the current one, and that code imports packages.
  symlinkSync(join(app, 'node_modules'), join(work.root, 'node_modules'));
  await runTool('Astro', ['src/cli/build-pages.ts'], work);
  console.log('Building the search index');
  await runTool('Pagefind', ['node_modules/pagefind/lib/runner/bin.cjs', '--site', work.html], work);

  removeUnusedPagefind(join(work.html, 'pagefind'));

  publish(work.html, out, { generator: `modxigen ${version}`, owner: outputOwner(out, doxyfile.folder) });
  const files = listFiles(work.html);
  const bytes = files.reduce((sum, file) => sum + statSync(join(work.html, file)).size, 0);
  const pages = files.filter((file) => file.endsWith('.html')).length;
  const seconds = Math.round((performance.now() - started) / 1000);
  console.log(`${site.name || 'The site'} is ready in ${out} after ${seconds} s`);
  console.log(
    `Pages: ${pages}, ${(bytes / 1e6).toFixed(1)} MB. Documented files: ${site.stats.files}, types: ${site.stats.types}, ` +
      `functions: ${site.stats.functions}.`,
  );
}

/** Pagefind also writes its own search box in several flavors. The site has its own, which only needs the engine. */
function removeUnusedPagefind(folder: string): void {
  for (const file of readdirSync(folder)) {
    if (/^pagefind-(ui|modular-ui|component-ui|highlight)\./.test(file)) rmSync(join(folder, file));
  }
}

async function runDoxygen(doxyfile: Doxyfile, work: Work, allowWarnings: boolean): Promise<string> {
  const strict = failsOnWarnings(doxyfile.settings) && !allowWarnings;
  const outDir = join(work.root, 'doxygen');
  const override = join(work.root, 'Doxyfile');
  const plantumlJar = join(work.root, 'plantuml.jar');
  mkdirSync(outDir);
  writeFileSync(plantumlJar, '');
  writeFileSync(override, overrideText({ doxyfile: doxyfile.path, outDir, plantumlJar, strict }));

  const { code, stdout, stderr } = await run(['doxygen', override], { cwd: doxyfile.folder });
  const messages = withoutLanguageNotice(stderr);
  if (messages.trim()) console.error(messages.trimEnd());
  const xmlDir = join(outDir, 'xml');
  // With only the language notice left there was nothing to fail for, and the XML is complete.
  const failed = code !== 0 && !(strict && code === 1 && messages === '' && existsSync(join(xmlDir, 'index.xml')));
  if (failed) {
    throw new UserError(
      strict
        ? 'Doxygen reported the problems above and the Doxyfile sets WARN_AS_ERROR, so nothing was published. ' +
          'Fix them, or use --allow-warnings.'
        : `Doxygen failed with exit code ${code}; nothing was published. ${stdout.trim()}`.trimEnd(),
    );
  }
  return xmlDir;
}

async function runTool(name: string, [script, ...args]: [string, ...string[]], work: Work, cwd = work.root): Promise<string> {
  const { code, stdout, stderr } = await run([process.execPath, join(app, script), ...args], {
    cwd,
    env: { MODXIGEN_DATA: work.data, MODXIGEN_CONFIG: work.config, ASTRO_TELEMETRY_DISABLED: '1', NODE_ENV: 'production' },
  });
  // The system ends the process that takes too much memory, and it has no time to say anything.
  if (code === 137) throw new UserError(`${name} was stopped, probably for lack of memory; nothing was published.`);
  if (code !== 0) throw new UserError(`${name} failed; nothing was published.\n${stdout}${stderr}`.trimEnd());
  return stdout;
}
