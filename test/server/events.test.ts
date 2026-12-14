import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createStargazeServer, HOST } from '../../src/server/server.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function start(options: { watch?: boolean; keepAliveMs?: number } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'stargaze-sse-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  const stargaze = createStargazeServer({
    root,
    webDir: join(root, 'no-web'),
    version: '0',
    userDir: NO_USER_DIR,
    watch: options.watch ? { settleMs: 100, coalesceMs: 200 } : false,
    keepAliveMs: options.keepAliveMs,
  });
  const base = `http://${HOST}:${await stargaze.listen(0)}`;
  cleanups.push(() => stargaze.close());
  return { root, stargaze, base };
}

/** A minimal SSE client: collects raw text and resolves when `predicate` matches. */
async function connect(base: string) {
  const controller = new AbortController();
  const response = await fetch(`${base}/api/events`, { signal: controller.signal });
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = '';
  const waitFor = async (predicate: (text: string) => boolean, ms = 8000) => {
    const deadline = Date.now() + ms;
    while (!predicate(text)) {
      if (Date.now() > deadline) throw new Error(`timed out; received: ${JSON.stringify(text)}`);
      const { value, done } = await reader.read();
      if (done) throw new Error('stream ended');
      text += decoder.decode(value, { stream: true });
    }
    return text;
  };
  const events = () =>
    text
      .split('\n\n')
      .filter((block) => block.startsWith('data: '))
      .map((block) => JSON.parse(block.slice('data: '.length)) as unknown);
  return { response, waitFor, events, close: () => controller.abort() };
}

test('the stream opens with SSE headers and a retry interval', async () => {
  const { base } = await start();
  const client = await connect(base);
  expect(client.response.status).toBe(200);
  expect(client.response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
  expect(client.response.headers.get('cache-control')).toBe('no-store');
  expect(await client.waitFor((t) => t.includes(': connected'))).toMatch(/^retry: 2000\n/);
  client.close();
});

test('spec scenario: a client receives an invalidation after a file edit', async () => {
  const { root, base } = await start({ watch: true });
  const client = await connect(base);
  await client.waitFor((t) => t.includes(': connected'));

  const tasks = join(root, 'openspec', 'changes', 'add-login', 'tasks.md');
  writeFileSync(tasks, readFileSync(tasks, 'utf8').replace('- [ ] 2.1', '- [x] 2.1'));

  await client.waitFor((t) => t.includes('data: '));
  expect(client.events()).toEqual([{ type: 'changed', scopes: ['change:add-login', 'groups'] }]);

  // By the time the event arrives, the API already serves the new state.
  const login = await (await fetch(`${base}/api/changes/add-login`)).json();
  expect(login.progress.completed).toBe(5);
  client.close();
});

test('every connected client receives the event', async () => {
  const { stargaze, base } = await start();
  const clients = await Promise.all([connect(base), connect(base)]);
  for (const client of clients) await client.waitFor((t) => t.includes(': connected'));
  stargaze.refresh(['specs']);
  for (const client of clients) {
    await client.waitFor((t) => t.includes('data: '));
    expect(client.events()).toEqual([{ type: 'changed', scopes: ['specs'] }]);
    client.close();
  }
});

test('keep-alive comments are sent while the stream is idle', async () => {
  const { base } = await start({ keepAliveMs: 50 });
  const client = await connect(base);
  const text = await client.waitFor((t) => t.split(': keep-alive').length > 2);
  expect(text).not.toContain('data: ');
  client.close();
});

test('a closed client is dropped, and closing the server ends open streams', async () => {
  const { stargaze, base } = await start();
  const gone = await connect(base);
  await gone.waitFor((t) => t.includes(': connected'));
  gone.close();
  const open = await connect(base);
  await open.waitFor((t) => t.includes(': connected'));
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Refreshing after a client left must not fail, and the remaining client still gets it.
  expect(() => stargaze.refresh(['history'])).not.toThrow();
  await open.waitFor((t) => t.includes('data: '));

  const started = Date.now();
  await stargaze.close();
  expect(Date.now() - started).toBeLessThan(2000);
  await expect(open.waitFor(() => false, 2000)).rejects.toThrow();
});
