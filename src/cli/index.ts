#!/usr/bin/env node
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';

const { version } = createRequire(import.meta.url)('../../package.json') as { version: string };

const USAGE = `Usage: stargaze [path] [options]

Open a live dashboard for the OpenSpec project at or above [path]
(default: the current directory).

Options:
  --port <n>     Use exactly this port instead of picking a free one
  --no-open      Start the server without opening the browser
  -h, --help     Show this help
  -v, --version  Show the version
`;

function main(argv: string[]): number {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        port: { type: 'string' },
        'no-open': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n\n${USAGE}`);
    return 1;
  }

  if (parsed.values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (parsed.values.version) {
    process.stdout.write(`${version}\n`);
    return 0;
  }

  process.stderr.write('stargaze: the dashboard is not implemented yet.\n');
  return 1;
}

process.exitCode = main(process.argv.slice(2));
