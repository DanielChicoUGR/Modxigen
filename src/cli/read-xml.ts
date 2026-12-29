import { writeFileSync } from 'node:fs';
import { readSite } from '../doxygen/index.ts';

// A process of its own, so that Astro has the memory that reading the XML takes. The model goes to a file, and its summary
// to the standard output.
const [xmlDir, projectDir, assetsDir, version, output] = process.argv.slice(2) as [string, string, string, string, string];
const site = await readSite({ xmlDir, projectDir, assetsDir, version });
writeFileSync(output, JSON.stringify(site));
console.log(JSON.stringify({ name: site.project.name, compounds: Object.keys(site.compounds).length, stats: site.stats }));
