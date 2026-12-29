import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { UserError } from './errors.ts';

export const CONFIG_FILE = 'modxigen.json';

/** What Doxygen cannot say. The site reads this as JSON from MODXIGEN_CONFIG. */
export interface SiteConfig {
  site?: string;
  /** Always starts and ends with "/". */
  base: string;
  repository?: string;
  accent?: string;
  links: { label: string; href: string }[];
}

type Problem = { problem: string };
const fail = (problem: string): Problem => ({ problem });
const isProblem = (value: unknown): value is Problem => typeof value === 'object' && value !== null && 'problem' in value;

function webUrl(value: unknown): string | Problem {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  if (!url || !/^https?:$/.test(url.protocol)) return fail('must be a full address, such as "https://example.com"');
  return value as string;
}

function site(value: unknown): string | Problem {
  const url = webUrl(value);
  if (isProblem(url)) return url;
  const { origin, pathname, search, hash } = new URL(url);
  if (pathname !== '/' || search || hash) return fail(`must be only the origin; use "site": "${origin}" and "base": "${pathname}"`);
  return origin;
}

function base(value: unknown): string | Problem {
  if (typeof value !== 'string' || /^[a-z][a-z\d+.-]*:|^\/\/|[?#\\\s]|(^|\/)\.\.?(\/|$)/i.test(value)) {
    return fail('must be a path, such as "/my-project/"');
  }
  const path = value.replace(/^\/+|\/+$/g, '');
  return path ? `/${path}/` : '/';
}

function accent(value: unknown): string | Problem {
  // It ends up inside a style sheet, so only things that can be nothing but a color.
  const color = /^(#([\da-f]{3}|[\da-f]{6})|(rgb|hsl|hwb|lab|lch|oklab|oklch)\([\da-z\s.,%+-]+\))$/i;
  if (typeof value !== 'string' || !color.test(value)) return fail('must be a CSS color, such as "#0a7f5a" or "oklch(0.5 0.1 158)"');
  return value;
}

function links(value: unknown): SiteConfig['links'] | Problem {
  if (!Array.isArray(value)) return fail('must be a list of { "label": …, "href": … }');
  for (const [index, item] of value.entries()) {
    const at = `item ${index + 1}`;
    if (typeof item !== 'object' || item === null) return fail(`${at} must be { "label": …, "href": … }`);
    const extra = Object.keys(item).find((key) => key !== 'label' && key !== 'href');
    if (extra) return fail(`${at} has an unknown key "${extra}"`);
    if (typeof item.label !== 'string' || !item.label.trim()) return fail(`${at} needs a "label"`);
    if (typeof item.href !== 'string' || !/^(https?:\/\/|mailto:|\/(?!\/))/i.test(item.href)) {
      return fail(`${at} needs an "href" that starts with https://, http://, mailto: or /`);
    }
  }
  return value;
}

const checks = { site, base, repository: webUrl, accent, links };
type Key = keyof typeof checks;

/** Checks the values one by one, so that the message names the key and says what is expected. */
export function validateConfig(input: unknown, where: string): Partial<SiteConfig> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new UserError(`${where}: must contain a JSON object, { … }.`);
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(checks, key)) {
      throw new UserError(`${where}: unknown key "${key}". Known keys: ${Object.keys(checks).join(', ')}.`);
    }
    const checked = checks[key as Key](value);
    if (isProblem(checked)) throw new UserError(`${where}: "${key}" ${checked.problem}.`);
    result[key] = checked;
  }
  return result;
}

/** modxigen.json from the Doxyfile's folder, if there is one, with the command line on top. */
export function loadConfig(folder: string, flags: { site?: string; base?: string }): SiteConfig {
  const file = join(folder, CONFIG_FILE);
  let fromFile: Partial<SiteConfig> = {};
  if (existsSync(file)) {
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      throw new UserError(`${file}: ${(error as Error).message}`);
    }
    fromFile = validateConfig(json, file);
  }
  const given = Object.fromEntries(Object.entries(flags).filter(([, value]) => value !== undefined));
  return { base: '/', links: [], ...fromFile, ...validateConfig(given, 'Command line') };
}
