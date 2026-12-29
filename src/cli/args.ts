import { parseArgs } from 'node:util';
import { UserError } from './errors.ts';

export interface Options {
  doxyfile?: string;
  out?: string;
  base?: string;
  site?: string;
  allowWarnings: boolean;
  help: boolean;
  version: boolean;
}

export const HELP = `Usage: modxigen [options]

Builds a static documentation site from a project that already uses Doxygen.

  --doxyfile <file>   Doxyfile to use (default: Doxyfile in the current folder)
  --out <folder>      Where to write the site (default: /dist in the container, dist outside it)
  --base <path>       Path the site is served from, for example /my-project/
  --site <url>        Address the site is served from, for example https://docs.example.com
  --allow-warnings    Publish even if the Doxyfile sets WARN_AS_ERROR and there are warnings
  --version           Print the version
  --help              Print this help

--base and --site win over the same settings in modxigen.json, next to the Doxyfile.
`;

export function parseOptions(argv: string[]): Options {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        doxyfile: { type: 'string' },
        out: { type: 'string' },
        base: { type: 'string' },
        site: { type: 'string' },
        'allow-warnings': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', default: false },
      },
    }));
  } catch (error) {
    // Node's first sentence says what is wrong; the rest is advice about "--" that does not apply here.
    throw new UserError(`${(error as Error).message.split('. ')[0]}. See modxigen --help.`);
  }
  for (const name of ['doxyfile', 'out'] as const) {
    if (values[name] === '') throw new UserError(`--${name} needs a value.`);
  }
  const { 'allow-warnings': allowWarnings, ...rest } = values;
  return { ...rest, allowWarnings };
}
