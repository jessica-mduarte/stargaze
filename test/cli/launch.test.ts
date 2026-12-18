import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { canSetUp, launch, parsePort, PORT_SCAN, type LaunchDeps } from '../../src/cli/launch.js';
import { findOpenSpecRoot } from '../../src/core/root.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const SAMPLE = join(FIXTURES, 'sample');

const cleanups: (() => Promise<unknown> | unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function deps(overrides: Partial<LaunchDeps> = {}) {
  const output = { out: '', err: '', opened: [] as string[] };
  const value: LaunchDeps = {
    cwd: SAMPLE,
    version: '0',
    webDir: join(FIXTURES, 'no-web'),
    userDir: join(FIXTURES, 'empty', 'openspec', 'specs'),
    out: (text) => (output.out += text),
    err: (text) => (output.err += text),
    openBrowser: async (url) => output.opened.push(url),
    recordDir: tempDir('stargaze-records-'),
    ...overrides,
  };
  return { deps: value, output };
}

async function run(options: Parameters<typeof launch>[0], d: LaunchDeps) {
  const result = await launch(options, d);
  if (result.stop) cleanups.push(() => result.stop());
  return result;
}

/** Holds a port on 127.0.0.1 so the dashboard cannot use it. */
async function occupy(port = 0): Promise<{ port: number; server: Server }> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });
  cleanups.push(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  return { port: typeof address === 'object' && address ? address.port : port, server };
}

/** A free port with `count` free ports after it is not guaranteed, so pick and retry. */
async function freePort(): Promise<number> {
  const { port, server } = await occupy();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

describe('no OpenSpec project', () => {
  test('spec scenario: a plain folder starts in setup mode and creates no files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'stargaze-plain-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(join(dir, 'src'));
    expect(findOpenSpecRoot(dir)).toBeNull(); // precondition: nothing above the temp folder

    const { deps: d, output } = deps({ cwd: join(dir, 'src') });
    const result = await run({ open: false }, d);

    expect(result.code).toBe(0);
    expect(result.root).toBe(join(dir, 'src'));
    expect(output.out).toContain(`"${join(dir, 'src')}" is not an OpenSpec project yet`);
    expect(output.out).toContain(`Dashboard: ${result.url}`);
    const setup = (await (await fetch(`${result.url}api/setup`)).json()) as { setup: boolean };
    expect(setup.setup).toBe(true);
    expect(readdirSync(join(dir, 'src'))).toEqual([]);
  });

  test.each([
    ['the home folder', (dir: string) => ({ cwd: dir, home: dir })],
    ['a drive root', (dir: string) => ({ cwd: parse(dir).root, home: dir })],
  ])('spec scenario: %s exits non-zero with the explanation', async (_, where) => {
    const dir = mkdtempSync(join(tmpdir(), 'stargaze-home-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const { deps: d, output } = deps(where(dir));
    if (findOpenSpecRoot(d.cwd)) return; // a drive root that is itself an OpenSpec project
    const result = await run({ open: true }, d);
    expect(result.code).toBe(1);
    expect(output.err).toContain('no OpenSpec project found at or above');
    expect(output.err).toContain('openspec init');
    expect(output.opened).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  });

  test('a path that does not exist', async () => {
    const { deps: d, output } = deps();
    expect((await run({ path: 'no/such/folder', open: false }, d)).code).toBe(1);
    expect(output.err).toContain('does not exist');
  });
});

describe('starting', () => {
  test('spec scenario: from a subfolder, finds the root, prints the URL and opens it', async () => {
    const { deps: d, output } = deps({
      cwd: join(SAMPLE, 'openspec', 'changes', 'add-login'),
      basePort: await freePort(),
    });
    const result = await run({ open: true }, d);
    expect(result.code).toBe(0);
    expect(result.root).toBe(SAMPLE);
    expect(output.out).toContain(`Dashboard: ${result.url}`);
    expect(output.opened).toEqual([result.url]);
    const health = await (await fetch(`${result.url}api/health`)).json();
    expect(health.root).toBe(SAMPLE);
  });

  test('spec scenario: an explicit path from another folder', async () => {
    const { deps: d } = deps({ cwd: FIXTURES, basePort: await freePort() });
    const result = await run({ path: 'sample/openspec/specs', open: false }, d);
    expect(result.root).toBe(SAMPLE);
  });

  test('spec scenario: --no-open prints the URL without opening a browser', async () => {
    const { deps: d, output } = deps({ basePort: await freePort() });
    const result = await run({ open: false }, d);
    expect(output.out).toContain(result.url!);
    expect(output.opened).toEqual([]);
  });

  test('a browser that fails to open is reported, and the dashboard keeps running', async () => {
    const { deps: d, output } = deps({
      basePort: await freePort(),
      openBrowser: () => Promise.reject(new Error('no browser')),
    });
    const result = await run({ open: true }, d);
    expect(result.code).toBe(0);
    expect(output.err).toContain(`Open ${result.url} yourself`);
  });

  test('spec scenario: a store-backed project shows a notice and still starts', async () => {
    const { deps: d, output } = deps({ cwd: join(FIXTURES, 'store'), basePort: await freePort() });
    const result = await run({ open: false }, d);
    expect(result.code).toBe(0);
    expect(output.out).toContain('declares store "team-plans"');
  });
});

describe('ports', () => {
  test('spec scenario: a busy default port moves to the next free one', async () => {
    const { port: busy } = await occupy();
    const { deps: d, output } = deps({ basePort: busy });
    const result = await run({ open: false }, d);
    expect(result.code).toBe(0);
    const used = Number(new URL(result.url!).port);
    expect(used).toBeGreaterThan(busy);
    expect(used).toBeLessThanOrEqual(busy + PORT_SCAN);
    expect(output.out).toContain(`http://127.0.0.1:${used}/`);
  });

  test('spec scenario: a busy --port fails and names the port', async () => {
    const { port: busy } = await occupy();
    const { deps: d, output } = deps();
    const result = await run({ port: busy, open: true }, d);
    expect(result.code).toBe(1);
    expect(output.err).toBe(`stargaze: port ${busy} is already in use.\n`);
    expect(output.opened).toEqual([]);
  });

  test('a free --port is used exactly', async () => {
    const port = await freePort();
    const { deps: d } = deps();
    const result = await run({ port, open: false }, d);
    expect(result.url).toBe(`http://127.0.0.1:${port}/`);
  });

  test('--port values are validated', () => {
    expect(parsePort('8080')).toBe(8080);
    for (const bad of ['0', '65536', '-1', '80.5', 'abc', '']) {
      expect(typeof parsePort(bad)).toBe('string');
    }
  });
});

describe('canSetUp', () => {
  test('refuses the home folder and drive roots, allows other folders', () => {
    const home = join(tmpdir(), 'someone');
    expect(canSetUp(home, home)).toBe(false);
    expect(canSetUp(parse(home).root, home)).toBe(false);
    expect(canSetUp(join(home, 'work', 'shop'), home)).toBe(true);
  });
});
