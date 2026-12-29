import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkOutput, listFiles, MANIFEST, publish, readManifest } from '../../src/cli/publish.ts';

let root: string;
let out: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'modxigen-test-'));
  out = join(root, 'dist');
  mkdirSync(out);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function write(folder: string, files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

let count = 0;
function run(files: Record<string, string>): void {
  const site = join(root, `site-${count++}`);
  write(site, files);
  publish(site, out, { generator: 'test' });
}

test('replaces what it wrote before and keeps everything else', () => {
  write(out, { CNAME: 'docs.example.com', 'notes/mine.txt': 'x' });
  run({ 'index.html': '1', 'old/index.html': '1', 'notes/index.html': '1' });
  run({ 'index.html': '2', 'new/index.html': '2' });
  expect(listFiles(out)).toEqual([MANIFEST, 'CNAME', 'index.html', 'new/index.html', 'notes/mine.txt']);
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('2');
  expect(readManifest(out)).toEqual(['index.html', 'new/index.html']);
});

test('a file may become a folder, and the other way round', () => {
  run({ a: '1', 'b/c/d': '1' });
  run({ 'a/x': '2', b: '2' });
  expect(listFiles(out)).toEqual([MANIFEST, 'a/x', 'b']);
});

test('refuses to touch files of somebody else, before changing anything', () => {
  write(out, { 'index.html': 'mine' });
  expect(() => checkOutput(out, true)).toThrow('index.html');
  expect(() => run({ 'index.html': 'new', 'other.html': 'new' })).toThrow('files that ModXigen did not write');
  expect(listFiles(out)).toEqual(['index.html']);
  expect(readFileSync(join(out, 'index.html'), 'utf8')).toBe('mine');
});

test('does not write through a link', () => {
  const elsewhere = join(root, 'elsewhere');
  mkdirSync(elsewhere);
  symlinkSync(elsewhere, join(out, 'api'));
  expect(() => run({ 'api/index.html': 'x' })).toThrow('  api');
  expect(listFiles(elsewhere)).toEqual([]);
});

test('does not delete through a link that took the place of a folder', () => {
  run({ 'api/index.html': '1' });
  rmSync(join(out, 'api'), { recursive: true });
  write(root, { 'elsewhere/index.html': 'precious' });
  symlinkSync(join(root, 'elsewhere'), join(out, 'api'));
  run({ 'index.html': '2' });
  expect(listFiles(join(root, 'elsewhere'))).toEqual(['index.html']);
});

test('ignores a manifest that points outside the folder', () => {
  write(root, { 'precious.txt': 'x' });
  for (const files of [['../precious.txt'], [join(root, 'precious.txt')], ['a/../../precious.txt'], [''], 'x']) {
    writeFileSync(join(out, MANIFEST), JSON.stringify({ files }));
    expect(readManifest(out)).toEqual([]);
  }
  run({ 'index.html': '1' });
  expect(readFileSync(join(root, 'precious.txt'), 'utf8')).toBe('x');
});

test('the default output has to be mounted; another one is created', () => {
  expect(() => checkOutput(join(root, 'missing'), true)).toThrow(`-v "$PWD/dist:${join(root, 'missing')}"`);
  checkOutput(join(root, 'created'), false);
  expect(listFiles(join(root, 'created'))).toEqual([]);
  expect(() => checkOutput(join(root, 'a/b'), false)).toThrow('Cannot create');
});
