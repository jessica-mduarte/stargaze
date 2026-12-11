#!/usr/bin/env node
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import open from 'open';
import { launch, parsePort } from './launch.js';
import { defaultRecordDir, removeRecord } from './record.js';
import { installShutdown } from './shutdown.js';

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

async function main(argv: string[]): Promise<number> {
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
  if (parsed.positionals.length > 1) {
    process.stderr.write(`Expected at most one path.\n\n${USAGE}`);
    return 1;
  }

  let port: number | undefined;
  if (parsed.values.port !== undefined) {
    const result = parsePort(parsed.values.port);
    if (typeof result === 'string') {
      process.stderr.write(`stargaze: ${result}\n`);
      return 1;
    }
    port = result;
  }

  const result = await launch(
    { path: parsed.positionals[0], port, open: !parsed.values['no-open'] },
    {
      cwd: process.cwd(),
      version,
      // The built web app sits next to the CLI: dist/cli → dist/web.
      webDir: fileURLToPath(new URL('../web/', import.meta.url)),
      out: (text) => process.stdout.write(text),
      err: (text) => process.stderr.write(text),
      openBrowser: (url) => open(url),
      recordDir: defaultRecordDir(),
    },
  );
  if (result.stop) {
    const { root } = result;
    installShutdown(
      result.stop,
      () => removeRecord(root, defaultRecordDir()),
      process,
      (text) => process.stdout.write(text),
    );
  }
  return result.code;
}

process.exitCode = await main(process.argv.slice(2));
