import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { launch, type LaunchDeps } from '../../src/cli/launch.js';
import {
  findRunning,
  isProcessAlive,
  readRecord,
  recordPath,
  writeRecord,
} from '../../src/cli/record.js';
import { installShutdown, type ShutdownProcess } from '../../src/cli/shutdown.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const SAMPLE = join(FIXTURES, 'sample');

const cleanups: (() => Promise<unknown> | unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-records-'));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** The id of a process that has already exited. */
function deadPid(): number {
  const child = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], {
    encoding: 'utf8',
  });
  return Number(child.stdout);
}

function deps(recordDir: string, cwd = SAMPLE) {
  const opened: string[] = [];
  const out: string[] = [];
  const value: LaunchDeps = {
    cwd,
    version: '0',
    webDir: join(FIXTURES, 'no-web'),
    userDir: join(FIXTURES, 'empty', 'openspec', 'specs'),
    out: (text) => out.push(text),
    err: () => {},
    openBrowser: async (url) => opened.push(url),
    recordDir,
    basePort: 0,
  };
  return { deps: value, opened, out };
}

async function start(recordDir: string, cwd = SAMPLE) {
  const d = deps(recordDir, cwd);
  const result = await launch({ open: false }, d.deps);
  if (result.stop) cleanups.push(() => result.stop());
  return { result, ...d };
}

describe('record file', () => {
  test('is written after listening, in the temp folder keyed by the project', async () => {
    const dir = tempDir();
    const { result } = await start(dir);
    const record = readRecord(SAMPLE, dir);
    expect(record).toMatchObject({ pid: process.pid, port: Number(new URL(result.url!).port) });
    expect(Date.parse(record!.startedAt)).not.toBeNaN();
    expect(recordPath(SAMPLE, dir)).toMatch(/[\\/][0-9a-f]{40}\.json$/);
    // Nothing is written in the project.
    expect(existsSync(join(SAMPLE, '.stargaze'))).toBe(false);
  });

  test('stop() closes the server and removes the record', async () => {
    const dir = tempDir();
    const { result } = await start(dir);
    await result.stop!();
    expect(readRecord(SAMPLE, dir)).toBeNull();
    await expect(fetch(`${result.url}api/health`)).rejects.toThrow();
    await result.stop!(); // a second stop is harmless
  });

  test('an unreadable record counts as none', () => {
    const dir = tempDir();
    writeRecord(SAMPLE, { pid: 1, port: 1, startedAt: '' }, dir);
    writeFileSync(recordPath(SAMPLE, dir), 'not json');
    expect(readRecord(SAMPLE, dir)).toBeNull();
  });
});

describe('reuse', () => {
  test('spec scenario: a second launch opens the running dashboard instead of starting one', async () => {
    const dir = tempDir();
    const first = await start(dir);
    const second = deps(dir, join(SAMPLE, 'openspec', 'changes'));
    const result = await launch({ open: true }, second.deps);
    expect(result).toMatchObject({ code: 0, reused: true, url: first.result.url });
    expect(result.server).toBeUndefined();
    expect(second.opened).toEqual([first.result.url]);
    expect(second.out.join('')).toContain('already running');
  });

  test('a dashboard for another project is not reused', async () => {
    const dir = tempDir();
    const first = await start(dir);
    const { result } = await start(dir, join(FIXTURES, 'store'));
    expect(result.reused).toBe(false);
    expect(result.url).not.toBe(first.result.url);
    expect(readdirSync(dir)).toHaveLength(2);
  });

  test('spec scenario: a stale record after a killed process starts a new server', async () => {
    const dir = tempDir();
    const pid = deadPid();
    expect(isProcessAlive(pid)).toBe(false);
    writeRecord(SAMPLE, { pid, port: 9, startedAt: new Date().toISOString() }, dir);

    const { result } = await start(dir);
    expect(result.reused).toBe(false);
    expect(readRecord(SAMPLE, dir)?.pid).toBe(process.pid);
  });

  test('a live process that is not answering as this dashboard is stale too', async () => {
    const dir = tempDir();
    // This test process is alive, but nothing listens on port 9 for this project.
    writeRecord(SAMPLE, { pid: process.pid, port: 9, startedAt: '' }, dir);
    expect(await findRunning(SAMPLE, dir)).toBeNull();
    expect(readRecord(SAMPLE, dir)).toBeNull();
  });
});

describe('Ctrl+C', () => {
  class FakeProcess extends EventEmitter implements ShutdownProcess {
    exitCode: number | undefined;
    exit(code?: number) {
      this.exitCode = code;
    }
  }

  test('SIGINT stops the dashboard, removes the record and exits 0', async () => {
    const dir = tempDir();
    const { result } = await start(dir);
    const proc = new FakeProcess();
    const said: string[] = [];
    installShutdown(
      result.stop!,
      () => {},
      proc,
      (text) => said.push(text),
    );

    proc.emit('SIGINT');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(proc.exitCode).toBe(0);
    expect(said.join('')).toContain('Stopping Stargaze');
    expect(readRecord(SAMPLE, dir)).toBeNull();
    await expect(fetch(`${result.url}api/health`)).rejects.toThrow();

    // spec scenario: a later launch starts a fresh server.
    const { result: next } = await start(dir);
    expect(next.reused).toBe(false);
  });

  test('SIGTERM does the same, and any exit runs the record cleanup', async () => {
    const proc = new FakeProcess();
    let stops = 0;
    let exits = 0;
    installShutdown(
      async () => void (stops += 1),
      () => void (exits += 1),
      proc,
      () => {},
    );
    proc.emit('SIGTERM');
    await new Promise((resolve) => setTimeout(resolve, 20));
    proc.emit('exit');
    expect([stops, exits, proc.exitCode]).toEqual([1, 1, 0]);
  });
});
