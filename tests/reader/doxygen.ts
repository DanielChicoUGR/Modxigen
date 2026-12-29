/** Runs Doxygen on a project of the tests and reads the result. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readSite } from '../../src/doxygen';
import type { Site } from '../../src/model/types';

export interface Project { site: Site; xmlDir: string; projectDir: string; assetsDir: string; warnings: string }

const WORK = resolve(import.meta.dir, '../../.work/reader');

export async function readProject(name: string, projectDir: string): Promise<Project> {
  const out = join(WORK, name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // Doxygen drops the PlantUML diagrams unless this option names a file. It never runs it for XML.
  const jar = join(out, 'plantuml.jar');
  writeFileSync(jar, '');
  const doxyfile = [
    readFileSync(join(projectDir, 'Doxyfile'), 'utf8'),
    `OUTPUT_DIRECTORY=${out}`, `PLANTUML_JAR_PATH=${jar}`, 'GENERATE_XML=YES', 'XML_OUTPUT=xml', 'XML_PROGRAMLISTING=YES', 'GENERATE_HTML=NO',
    'GENERATE_LATEX=NO', 'QUIET=YES',
  ].join('\n');
  const run = Bun.spawnSync(['doxygen', '-'], { cwd: projectDir, stdin: Buffer.from(doxyfile) });
  if (!run.success) throw new Error(run.stderr.toString());
  return load(join(out, 'xml'), projectDir, join(out, 'assets'), run.stderr.toString());
}

export async function load(xmlDir: string, projectDir: string, assetsDir: string, warnings = ''): Promise<Project> {
  const site = await readSite({ xmlDir, projectDir, assetsDir, version: 'test' });
  return { site, xmlDir, projectDir, assetsDir, warnings };
}
