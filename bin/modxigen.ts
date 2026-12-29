#!/usr/bin/env bun
import { HELP, parseOptions } from '../src/cli/args.ts';
import { build } from '../src/cli/build.ts';
import { UserError } from '../src/cli/errors.ts';
import { version } from '../package.json';

// As the first process of a container there is no default reaction to these, and Ctrl+C would do nothing.
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));

try {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) console.log(HELP);
  else if (options.version) console.log(version);
  else await build(options, version);
} catch (error) {
  console.error(error instanceof UserError ? `modxigen: ${error.message}` : error);
  process.exitCode = 1;
}
