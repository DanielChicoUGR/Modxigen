/**
 * The same invariants on a real project, which has what nobody thinks of putting in a fixture:
 * MODXIGEN_TEST_XML=<xml folder> MODXIGEN_TEST_PROJECT=<folder of its Doxyfile> bun test tests/reader
 */
import { beforeAll, describe } from 'bun:test';
import { resolve } from 'node:path';
import { load, type Project } from './doxygen';
import { invariants } from './invariants';

const { MODXIGEN_TEST_XML: xmlDir, MODXIGEN_TEST_PROJECT: projectDir } = process.env;

describe.skipIf(!xmlDir || !projectDir)('a real project', () => {
  let project: Project;
  beforeAll(async () => {
    project = await load(xmlDir!, projectDir!, resolve(import.meta.dir, '../../.work/reader/real/assets'));
  });
  invariants(() => project);
});
