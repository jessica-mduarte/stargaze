import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { canonicalRoot } from '../cli/record.js';

/*
 * The connection file: which Claude Code session receives this project's requests. It holds
 * the session's inbox address and token, so it lives in the user's home folder, never in the
 * project, and is never served by the dashboard. One session per project; a new `connect`
 * replaces it.
 */

export interface Connection {
  /** The project root it was made for. */
  root: string;
  /** The session's inbox: a named pipe on Windows, a Unix socket elsewhere. */
  address: string;
  token: string;
  connectedAt: string;
}

/** `~/.stargaze/connections` */
export function connectionsDir(home = homedir()): string {
  return join(home, '.stargaze', 'connections');
}

/** `<connections>/<sha1 of the project's real path>.json` */
export function connectionPath(root: string, home = homedir()): string {
  const id = createHash('sha1').update(canonicalRoot(root)).digest('hex');
  return join(connectionsDir(home), `${id}.json`);
}

export function writeConnection(
  root: string,
  inbox: { address: string; token: string },
  home = homedir(),
  now = new Date(),
): Connection {
  const connection: Connection = { root, ...inbox, connectedAt: now.toISOString() };
  mkdirSync(connectionsDir(home), { recursive: true, mode: 0o700 });
  const path = connectionPath(root, home);
  writeFileSync(path, `${JSON.stringify(connection, null, 2)}\n`, { mode: 0o600 });
  // `mode` applies only when the file is created; a replaced file keeps its old mode.
  if (process.platform !== 'win32') chmodSync(path, 0o600);
  return connection;
}

export function readConnection(root: string, home = homedir()): Connection | null {
  try {
    const value = JSON.parse(
      readFileSync(connectionPath(root, home), 'utf8'),
    ) as Partial<Connection>;
    if (typeof value.address === 'string' && typeof value.token === 'string') {
      return value as Connection;
    }
  } catch {
    // Missing or unreadable: not connected.
  }
  return null;
}

/** Removes the connection; true when there was one. */
export function removeConnection(root: string, home = homedir()): boolean {
  const had = readConnection(root, home) !== null;
  rmSync(connectionPath(root, home), { force: true });
  return had;
}

/**
 * True when the inbox accepts connections. It opens the inbox and closes it without sending
 * anything, so the session receives nothing.
 */
export function isReachable(address: string, timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(address);
    const done = (result: boolean) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}
