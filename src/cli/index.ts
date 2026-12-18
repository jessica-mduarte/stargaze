#!/usr/bin/env node
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import open from 'open';
import { approvalCommand } from './approval.js';
import { connectCommand } from './connect.js';
import { requestCommand } from './request.js';
import { initCommand } from './init.js';
import { logCommand } from './log.js';
import { launch, parsePort } from './launch.js';
import { defaultRecordDir, removeRecord } from './record.js';
import { installShutdown } from './shutdown.js';

const { name: packageName, version } = createRequire(import.meta.url)('../../package.json') as {
  name: string;
  version: string;
};

const USAGE = `Usage: stargaze [path] [options]
       stargaze approval wait|status <change> [options]
       stargaze init [path] [--yes]
       stargaze log <change> <task> "<note>"
       stargaze connect|disconnect
       stargaze request wait|status [options]

Open a live dashboard for the OpenSpec project at or above [path]
(default: the current directory). "stargaze approval --help" describes the
review commands for agents; "stargaze init --help" the optional agent setup;
"stargaze log --help" the optional task notes; "stargaze connect --help" how
dashboard requests reach a Claude Code session, and "stargaze request --help"
the fallback for other agents. To open a project folder named "approval",
"init", "log", "connect", "disconnect" or "request", give it as ./approval.

Options:
  --port <n>     Use exactly this port instead of picking a free one
  --no-open      Start the server without opening the browser
  -h, --help     Show this help
  -v, --version  Show the version
`;

async function main(argv: string[]): Promise<number> {
  if (argv[0] === 'approval') {
    return approvalCommand(argv.slice(1), {
      cwd: process.cwd(),
      out: (text) => process.stdout.write(text),
      err: (text) => process.stderr.write(text),
    });
  }
  if (argv[0] === 'connect' || argv[0] === 'disconnect') {
    return connectCommand(argv[0], argv.slice(1), {
      cwd: process.cwd(),
      env: process.env,
      out: (text) => process.stdout.write(text),
      err: (text) => process.stderr.write(text),
    });
  }
  if (argv[0] === 'request') {
    return requestCommand(argv.slice(1), {
      cwd: process.cwd(),
      env: process.env,
      out: (text) => process.stdout.write(text),
      err: (text) => process.stderr.write(text),
    });
  }
  if (argv[0] === 'log') {
    return logCommand(argv.slice(1), {
      cwd: process.cwd(),
      out: (text) => process.stdout.write(text),
      err: (text) => process.stderr.write(text),
    });
  }
  if (argv[0] === 'init') {
    return initCommand(argv.slice(1), {
      cwd: process.cwd(),
      packageName,
      out: (text) => process.stdout.write(text),
      err: (text) => process.stderr.write(text),
      confirm: process.stdin.isTTY ? askYesNo : null,
    });
  }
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
      logs: true,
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

/** Asks in the terminal; only "y" or "yes" counts as yes. */
async function askYesNo(question: string): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await terminal.question(question)).trim());
  } finally {
    terminal.close();
  }
}

process.exitCode = await main(process.argv.slice(2));
