import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * The running-dashboard record: a small JSON file in the system temp folder (never in
 * the project) that lets a second `stargaze` in the same project reuse the running one.
 */

export interface RunningRecord {
  pid: number;
  port: number;
  startedAt: string;
}

/** Folder that holds the records: `<os temp>/stargaze`. */
export function defaultRecordDir(): string {
  return join(tmpdir(), 'stargaze');
}

/** The real, canonical path of a project root, so the same folder always maps to one record. */
export function canonicalRoot(root: string): string {
  try {
    return realpathSync.native(root);
  } catch {
    return root;
  }
}

/** `<dir>/<sha1 of the project's real path>.json` */
export function recordPath(root: string, dir: string): string {
  const id = createHash('sha1').update(canonicalRoot(root)).digest('hex');
  return join(dir, `${id}.json`);
}

export function writeRecord(root: string, record: RunningRecord, dir: string): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(recordPath(root, dir), `${JSON.stringify(record)}\n`);
}

export function readRecord(root: string, dir: string): RunningRecord | null {
  try {
    const value = JSON.parse(readFileSync(recordPath(root, dir), 'utf8')) as Partial<RunningRecord>;
    if (Number.isInteger(value.pid) && Number.isInteger(value.port)) return value as RunningRecord;
  } catch {
    // Missing or unreadable: there is no usable record.
  }
  return null;
}

export function removeRecord(root: string, dir: string): void {
  rmSync(recordPath(root, dir), { force: true });
}

/** True when a process with this id exists (signal 0 only checks; it sends nothing). */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * The URL of a dashboard already running for `root`, or null. A record whose process is
 * gone, or whose server does not answer `/api/health` with the same root, is stale: it is
 * removed so a new dashboard can start.
 */
export async function findRunning(root: string, dir: string): Promise<string | null> {
  const record = readRecord(root, dir);
  if (!record) return null;
  if (isProcessAlive(record.pid)) {
    const url = `http://127.0.0.1:${record.port}/`;
    try {
      const response = await fetch(`${url}api/health`, { signal: AbortSignal.timeout(1500) });
      const health = (await response.json()) as { root?: unknown };
      if (
        response.ok &&
        typeof health.root === 'string' &&
        canonicalRoot(health.root) === canonicalRoot(root)
      ) {
        return url;
      }
    } catch {
      // Not answering: treat as stale.
    }
  }
  removeRecord(root, dir);
  return null;
}
