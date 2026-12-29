/** Writes the model of a project as JSON: bun tests/reader/dump.ts <xml dir> <project dir> <output file> */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readSite } from '../../src/doxygen';

const [xmlDir, projectDir, output] = process.argv.slice(2);
if (!xmlDir || !projectDir || !output) {
  console.error('usage: bun tests/reader/dump.ts <xml dir> <project dir> <output file>');
  process.exit(1);
}
const start = performance.now();
const site = await readSite({ xmlDir, projectDir, assetsDir: join(dirname(output), 'assets'), version: 'dev' });
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(site));
console.log(`${Object.keys(site.compounds).length} compounds in ${Math.round(performance.now() - start)} ms`);
