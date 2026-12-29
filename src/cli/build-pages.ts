import { fileURLToPath } from 'node:url';
import { build } from 'astro';

// A process of its own, so that Astro starts without the memory used to read the XML.
// `sync` only writes types for content collections, which this site does not have, and it writes them in the app folder.
const options: Parameters<typeof build>[1] & { sync: boolean } = { sync: false };
await build({ root: fileURLToPath(new URL('../..', import.meta.url)) }, options);
