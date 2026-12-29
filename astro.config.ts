import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, passthroughImageService } from 'astro/config';

const app = fileURLToPath(new URL('.', import.meta.url));

// The command sets both variables. Without them (developing the site by hand) the model is read from .work/.
const data = resolve(process.env.MODXIGEN_DATA ??= join(app, '.work/site.json'));
const configFile = process.env.MODXIGEN_CONFIG;
const config: { site?: string; base?: string } =
  configFile && existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};

// Everything Astro and Vite write goes next to the model, because the app folder may be read-only.
const work = dirname(data);
const assembled = join(work, 'public');

export default defineConfig({
  // The command puts the project's assets and ours together there; by hand there may be only ours.
  publicDir: existsSync(assembled) ? assembled : join(app, 'public'),
  outDir: join(work, 'html'),
  cacheDir: join(work, 'cache/astro'),
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  site: config.site,
  base: config.base ?? '/',
  // Images come from the documented project and are published as they are; this also avoids needing sharp.
  image: { service: passthroughImageService() },
  devToolbar: { enabled: false },
  vite: { cacheDir: join(work, 'cache/vite') },
});
