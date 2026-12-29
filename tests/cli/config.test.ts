import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, validateConfig } from '../../src/cli/config.ts';

const folder = mkdtempSync(join(tmpdir(), 'modxigen-test-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

test('accepts every documented key', () => {
  const input = {
    site: 'https://docs.example.com/',
    base: 'project',
    repository: 'https://github.com/me/project',
    accent: 'oklch(0.5 0.1 158)',
    links: [{ label: 'Blog', href: 'https://example.com' }, { label: 'Home', href: '/' }],
  };
  expect(validateConfig(input, 'x')).toEqual({ ...input, site: 'https://docs.example.com', base: '/project/' });
});

test.each([['/', '/'], ['', '/'], ['/a', '/a/'], ['a/b/', '/a/b/']])('base %p becomes %p', (given, expected) => {
  expect(validateConfig({ base: given }, 'x').base).toBe(expected);
});

test.each([
  [[], 'x: must contain a JSON object, { … }.'],
  [{ colour: 'red' }, 'x: unknown key "colour". Known keys: site, base, repository, accent, links.'],
  [{ site: 'example.com' }, 'x: "site" must be a full address, such as "https://example.com".'],
  [{ site: 'https://me.github.io/p/' }, 'x: "site" must be only the origin; use "site": "https://me.github.io" and "base": "/p/".'],
  [{ base: 'https://a.b/c' }, 'x: "base" must be a path, such as "/my-project/".'],
  [{ base: '/a/../b' }, 'x: "base" must be a path, such as "/my-project/".'],
  [{ repository: 'git@github.com:me/p.git' }, 'x: "repository" must be a full address, such as "https://example.com".'],
  [{ accent: 'red;}body{' }, 'x: "accent" must be a CSS color, such as "#0a7f5a" or "oklch(0.5 0.1 158)".'],
  [{ links: {} }, 'x: "links" must be a list of { "label": …, "href": … }.'],
  [{ links: [{ label: 'a' }] }, 'x: "links" item 1 needs an "href" that starts with https://, http://, mailto: or /.'],
  [{ links: [{ label: 'a', href: 'javascript:alert(1)' }] }, 'x: "links" item 1 needs an "href" that starts with https://, http://, mailto: or /.'],
  [{ links: [{ label: 'a', href: '/', url: '' }] }, 'x: "links" item 1 has an unknown key "url".'],
])('explains what is wrong in %j', (input, message) => {
  expect(() => validateConfig(input, 'x')).toThrow(message);
});

test('without a file there are defaults, and the command line wins over the file', () => {
  expect(loadConfig(folder, {})).toEqual({ base: '/', links: [] });
  writeFileSync(join(folder, 'modxigen.json'), '{ "base": "/file/", "accent": "#123456" }');
  expect(loadConfig(folder, { base: '/flag', site: undefined })).toEqual({ base: '/flag/', accent: '#123456', links: [] });
  writeFileSync(join(folder, 'modxigen.json'), '{ "base": ');
  expect(() => loadConfig(folder, {})).toThrow(join(folder, 'modxigen.json'));
});
