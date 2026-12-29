import { expect, test } from 'bun:test';
import { parseOptions } from '../../src/cli/args.ts';

test('no arguments: everything by default', () => {
  expect(parseOptions([])).toEqual({ allowWarnings: false, help: false, version: false });
});

test('reads every option, with a space or an equals sign', () => {
  const options = parseOptions(['--doxyfile', 'docs/Doxyfile', '--out=site', '--base=/x/', '--site', 'https://a.b', '--allow-warnings']);
  expect(options).toEqual({
    doxyfile: 'docs/Doxyfile', out: 'site', base: '/x/', site: 'https://a.b', allowWarnings: true, help: false, version: false,
  });
});

test.each([
  [['--nope'], /^Unknown option '--nope'\. See modxigen --help\.$/],
  [['Doxyfile'], /^Unexpected argument 'Doxyfile'\. /],
  [['--out'], /--out/],
  [['--out='], /^--out needs a value\.$/],
])('rejects %p', (argv, message) => {
  expect(() => parseOptions(argv)).toThrow(message);
});
