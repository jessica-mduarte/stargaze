import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { parse, resolve } from 'node:path';
import { findOpenSpecRoot } from '../core/root.js';
import { createStargazeServer, HOST, type StargazeServer } from '../server/server.js';
import { findRunning, removeRecord, writeRecord } from './record.js';

export const DEFAULT_PORT = 4747;
/** How many ports after the default are tried when it is busy. */
export const PORT_SCAN = 20;

export interface LaunchOptions {
  /** Folder given on the command line, or the current folder. */
  path?: string;
  /** Exact port requested with `--port`. */
  port?: number;
  /** False with `--no-open`. */
  open: boolean;
}

export interface LaunchDeps {
  cwd: string;
  version: string;
  webDir: string;
  out: (text: string) => void;
  err: (text: string) => void;
  openBrowser: (url: string) => Promise<unknown>;
  /** First port to try when none is requested (tests use a free one). */
  basePort?: number;
  /** User schema folder override (tests). */
  userDir?: string;
  /** Folder for the running-dashboard record (default `<os temp>/stargaze`). */
  recordDir: string;
  /** Record implementation logs (the real CLI turns this on; tests opt in). */
  logs?: boolean;
  /** The user's home folder, where setup mode is refused (default: the real one; tests). */
  home?: string;
}

/** Whether `folder` may be set up from the dashboard: not a home folder, not a drive root. */
export function canSetUp(folder: string, home = homedir()): boolean {
  const same = (a: string, b: string) =>
    process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  return !same(resolve(folder), resolve(home)) && parse(resolve(folder)).root !== resolve(folder);
}

export type LaunchResult =
  | { code: 0; url: string; root: string; reused: true; server?: undefined; stop?: undefined }
  | {
      code: 0;
      url: string;
      root: string;
      reused: false;
      server: StargazeServer;
      /** Stops watching and serving, and removes the record. */
      stop: () => Promise<void>;
    }
  | {
      code: 1;
      url?: undefined;
      root?: undefined;
      reused?: undefined;
      server?: undefined;
      stop?: undefined;
    };

/** Parses `--port`; returns an error message when the value is not a usable port. */
export function parsePort(value: string): number | string {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    return `"${value}" is not a valid port; use a number from 1 to 65535.`;
  }
  return port;
}

/**
 * Starts the dashboard for the OpenSpec project at or above `options.path`, or in setup mode
 * for that folder when there is none.
 */
export async function launch(options: LaunchOptions, deps: LaunchDeps): Promise<LaunchResult> {
  const start = resolve(deps.cwd, options.path ?? '.');
  if (!existsSync(start)) {
    deps.err(`stargaze: "${start}" does not exist.\n`);
    return { code: 1 };
  }
  const found = findOpenSpecRoot(start);
  const setup = !found;
  if (setup && !canSetUp(start, deps.home)) {
    deps.err(
      `stargaze: no OpenSpec project found at or above "${start}".\n` +
        'An OpenSpec project has an openspec/ folder. Stargaze does not set up a home folder or a drive root:\n' +
        'run "openspec init" in your project folder, or run stargaze there to set it up from the dashboard.\n',
    );
    return { code: 1 };
  }
  // Without a project, the dashboard opens in setup mode for this folder.
  const root = found ?? start;

  const running = await findRunning(root, deps.recordDir);
  if (running) {
    deps.out(`Stargaze is already running for this project.\nDashboard: ${running}\n`);
    if (options.open) await openOrExplain(running, deps);
    return { code: 0, url: running, root, reused: true };
  }

  const server = createStargazeServer({
    root,
    webDir: deps.webDir,
    version: deps.version,
    userDir: deps.userDir,
    watch: true,
  });

  let port: number;
  try {
    port = await listenOnFreePort(server, options.port, deps.basePort ?? DEFAULT_PORT);
  } catch (error) {
    await server.close();
    deps.err(`stargaze: ${(error as Error).message}\n`);
    return { code: 1 };
  }

  const url = `http://${HOST}:${port}/`;
  writeRecord(
    root,
    { pid: process.pid, port, startedAt: new Date().toISOString() },
    deps.recordDir,
  );
  let stopped: Promise<void> | undefined;
  const stop = () =>
    (stopped ??= (async () => {
      removeRecord(root, deps.recordDir);
      await server.close();
    })());

  const model = server.model();
  if (setup) {
    deps.out(`"${root}" is not an OpenSpec project yet. You can set it up from the dashboard.\n`);
  } else {
    deps.out(`Stargaze is showing "${model.name}" (${root})\n`);
  }
  if (model.store) {
    deps.out(
      `Note: openspec/config.yaml declares store "${model.store}". Changes kept in an OpenSpec store ` +
        'are not shown in this version; the changes in this folder are.\n',
    );
  }
  deps.out(`Dashboard: ${url}\nPress Ctrl+C to stop.\n`);
  // After the address is shown, so the first git checkpoint never delays it.
  if (deps.logs) {
    void server.startLogs((error) =>
      deps.err(`stargaze: implementation log: ${(error as Error).message ?? String(error)}\n`),
    );
  }

  if (options.open) await openOrExplain(url, deps);
  return { code: 0, url, root, reused: false, server, stop };
}

async function openOrExplain(url: string, deps: LaunchDeps): Promise<void> {
  try {
    await deps.openBrowser(url);
  } catch {
    deps.err(`Could not open a browser. Open ${url} yourself.\n`);
  }
}

/** Listens on the requested port, or on the first free port from `base` to `base + PORT_SCAN`. */
async function listenOnFreePort(
  server: StargazeServer,
  requested: number | undefined,
  base: number,
): Promise<number> {
  if (requested !== undefined) {
    try {
      return await server.listen(requested);
    } catch (error) {
      throw portError(error, requested);
    }
  }
  for (let port = base; port <= base + PORT_SCAN; port++) {
    try {
      return await server.listen(port);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EADDRINUSE' && code !== 'EACCES') throw portError(error, port);
    }
  }
  throw new Error(
    `ports ${base} to ${base + PORT_SCAN} are all in use. Choose another one with --port <n>.`,
  );
}

function portError(error: unknown, port: number): Error {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === 'EADDRINUSE') return new Error(`port ${port} is already in use.`);
  if (code === 'EACCES') return new Error(`not allowed to use port ${port}.`);
  return new Error(`could not listen on port ${port}: ${(error as Error).message}`);
}
