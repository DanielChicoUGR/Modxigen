import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  failsOnWarnings, findDoxyfile, overrideText, parseSettings, readDoxyfile, withoutLanguageNotice,
} from '../../src/cli/doxyfile.ts';

const folder = mkdtempSync(join(tmpdir(), 'modxigen-test-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

test('reads the output of doxygen -x', () => {
  const settings = parseSettings(
    '# Difference with default Doxyfile\nPROJECT_NAME           = "Demo \\"x\\" one"\nOUTPUT_LANGUAGE        = Spanish\n' +
      'INPUT                  = src \\\n                         "other dir" \\\n                         README.md\nWARN_LOGFILE           =\n',
  );
  expect(settings.get('PROJECT_NAME')).toEqual(['Demo "x" one']);
  expect(settings.get('INPUT')).toEqual(['src', 'other dir', 'README.md']);
  expect(settings.get('WARN_LOGFILE')).toEqual([]);
});

test.each([[undefined, false], ['NO', false], ['YES', true], ['FAIL_ON_WARNINGS', true], ['FAIL_ON_WARNINGS_PRINT', true]])(
  'WARN_AS_ERROR = %p fails: %p',
  (value, expected) => {
    expect(failsOnWarnings(new Map(value ? [['WARN_AS_ERROR', [value]]] : []))).toBe(expected);
  },
);

test('the override includes the project file first and quotes paths', () => {
  const text = overrideText({ doxyfile: '/my "p"/Doxyfile', outDir: '/w', plantumlJar: '/w/p.jar', strict: true });
  expect(text.split('\n')[0]).toBe('@INCLUDE = "/my \\"p\\"/Doxyfile"');
  expect(text).toContain('WARN_AS_ERROR = FAIL_ON_WARNINGS\n');
  expect(text).not.toContain('OUTPUT_LANGUAGE');
});

test('drops only the notice about outdated translations', () => {
  const notice =
    'warning: The selected output language "spanish" has not been updated\nsince release 1.9.6.  As a result some sentences may appear in English.\n\n';
  expect(withoutLanguageNotice(notice)).toBe('');
  expect(withoutLanguageNotice(`${notice}/a.hpp:1: warning: x\n`)).toBe('/a.hpp:1: warning: x\n');
});

test('finds the Doxyfile, or says where there is one', () => {
  mkdirSync(join(folder, 'docs'));
  expect(() => findDoxyfile(folder)).toThrow(`There is no Doxyfile in ${folder}. `);
  writeFileSync(join(folder, 'docs/Doxyfile'), '');
  expect(() => findDoxyfile(folder)).toThrow('Add: --doxyfile docs/Doxyfile');
  expect(findDoxyfile(folder, 'docs/Doxyfile')).toBe(join(folder, 'docs/Doxyfile'));
  expect(() => findDoxyfile(folder, 'nope')).toThrow(`There is no Doxyfile at ${join(folder, 'nope')}.`);
});

test('relative paths start from the folder where INPUT exists', async () => {
  mkdirSync(join(folder, 'src'));
  const path = join(folder, 'docs/Doxyfile');
  writeFileSync(path, 'INPUT = src\n');
  expect((await readDoxyfile(path, folder)).folder).toBe(folder);
  writeFileSync(path, 'INPUT = ../src\n');
  expect((await readDoxyfile(path, folder)).folder).toBe(join(folder, 'docs'));
  writeFileSync(path, 'INPUT = missing\n');
  expect((await readDoxyfile(path, folder)).folder).toBe(join(folder, 'docs'));
  writeFileSync(join(folder, 'extra.cfg'), 'PROJECT_NAME = $(MODXIGEN_TEST_NAME)\nINPUT = src\n');
  writeFileSync(path, '@INCLUDE = extra.cfg\n');
  process.env.MODXIGEN_TEST_NAME = 'From the environment';
  const read = await readDoxyfile(path, folder);
  expect(read.folder).toBe(folder);
  expect(read.settings.get('PROJECT_NAME')?.join(' ')).toBe('From the environment');
  writeFileSync(path, '@INCLUDE = nowhere.cfg\n');
  expect(readDoxyfile(path, folder)).rejects.toThrow('nowhere.cfg');
});
