import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const SAMPLE = join(FIXTURES, 'sample');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let webDir: string;
let stargaze: StargazeServer;
let base: string;

beforeAll(async () => {
  webDir = mkdtempSync(join(tmpdir(), 'stargaze-web-'));
  writeFileSync(join(webDir, 'index.html'), '<!doctype html><div id="app"></div>');
  mkdirSync(join(webDir, 'assets'));
  writeFileSync(join(webDir, 'assets', 'app.js'), 'console.log(1)');
  writeFileSync(join(webDir, 'assets', 'mono.woff2'), 'wOF2');
  mkdirSync(join(webDir, 'brand'));
  writeFileSync(join(webDir, 'brand', 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(join(webDir, 'brand', 'favicon-32.png'), 'png');
  mkdirSync(join(webDir, 'licenses'));
  writeFileSync(join(webDir, 'licenses', 'Lucide-LICENSE.txt'), 'ISC License');
  stargaze = createStargazeServer({
    root: SAMPLE,
    webDir,
    version: '1.2.3',
    userDir: NO_USER_DIR,
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
});

afterAll(async () => {
  await stargaze.close();
  rmSync(webDir, { recursive: true, force: true });
});

async function getJson(path: string) {
  const response = await fetch(base + path);
  return { status: response.status, headers: response.headers, body: await response.json() };
}

describe('API', () => {
  test('GET /api/health', async () => {
    expect(await getJson('/api/health')).toMatchObject({
      status: 200,
      body: { ok: true, root: SAMPLE, version: '1.2.3' },
    });
  });

  test('GET /api/project: summary and a light change list', async () => {
    const { status, body } = await getJson('/api/project');
    expect(status).toBe(200);
    expect(body.name).toBe('sample');
    expect(body.summary.tasks).toEqual({ completed: 7, total: 19 });
    expect(body.changes).toHaveLength(10);
    const login = body.changes.find((c: { id: string }) => c.id === 'add-login');
    expect(login).toMatchObject({ state: 'in-progress', currentSection: '2. Server' });
    expect(login.tasks).toBeUndefined();
    expect(login.deltas).toBeUndefined();
  });

  test('GET /api/changes/:id', async () => {
    const { status, body } = await getJson('/api/changes/add-login');
    expect(status).toBe(200);
    expect(body.tasks).toHaveLength(11);
    expect(body.deltas[0].id).toBe('user-auth');
  });

  test('GET /api/changes/:id for an unknown change is 404', async () => {
    expect(await getJson('/api/changes/nope')).toMatchObject({
      status: 404,
      body: { error: 'No change named "nope"' },
    });
  });

  test('GET /api/specs', async () => {
    const { status, body } = await getJson('/api/specs');
    expect(status).toBe(200);
    expect(body.specs.map((s: { id: string }) => s.id)).toEqual(['identity/sessions', 'user-auth']);
  });

  test('GET /api/history and /api/history/:id', async () => {
    const list = await getJson('/api/history');
    expect(list.body.changes.map((c: { id: string }) => c.id)).toEqual([
      '2026-11-02-add-signup',
      'old-experiment',
    ]);
    const one = await getJson('/api/history/2026-11-02-add-signup');
    expect(one.body).toMatchObject({ archived: true, progress: { completed: 3, total: 3 } });
    expect((await getJson('/api/history/add-login')).status).toBe(404);
  });

  test('GET /api/documents', async () => {
    const { status, body } = await getJson(
      '/api/documents?path=openspec/changes/add-login/tasks.md',
    );
    expect(status).toBe(200);
    expect(body.path).toBe('openspec/changes/add-login/tasks.md');
    expect(body.content).toContain('## 1. Setup');
    expect(typeof body.modified).toBe('string');
  });

  test('GET /api/documents errors', async () => {
    expect((await getJson('/api/documents')).status).toBe(400);
    expect((await getJson('/api/documents?path=openspec/changes/nope.md')).status).toBe(404);
  });

  test('API responses are JSON, not cached, with security headers', async () => {
    const { headers } = await getJson('/api/health');
    expect(headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(headers.get('cache-control')).toBe('no-store');
    expect(headers.get('content-security-policy')).toBe("default-src 'self'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
  });

  test('unknown API path is 404, a wrong method is 405, a malformed URL is 400', async () => {
    expect((await getJson('/api/nothing')).status).toBe(404);
    // Sent as the dashboard page would, so it passes the POST guard and reaches the router.
    const post = await fetch(`${base}/api/health`, {
      method: 'POST',
      headers: { Origin: base, 'X-Stargaze-Token': stargaze.token },
    });
    expect([post.status, post.headers.get('allow')]).toEqual([405, 'GET']);
    expect((await getJson('/api/changes/%E0%A4%A')).status).toBe(400);
  });
});

describe('web app', () => {
  test('GET / serves index.html', async () => {
    const response = await fetch(`${base}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await response.text()).toContain('id="app"');
  });

  test('assets are served with their type; missing files are 404', async () => {
    const asset = await fetch(`${base}/assets/app.js`);
    expect([asset.status, asset.headers.get('content-type')]).toEqual([
      200,
      'text/javascript; charset=utf-8',
    ]);
    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404);
    expect((await fetch(`${base}/assets`)).status).toBe(404);
  });

  test('page addresses of the app serve index.html so the client router can show them', async () => {
    for (const path of ['/changes/add-workflow-phases', '/project', '/history/some-change/log']) {
      const response = await fetch(`${base}${path}`);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('id="app"');
    }
    expect((await fetch(`${base}/changes/missing.json`)).status).toBe(404);
  });

  test.each([
    ['/brand/favicon.svg', 'image/svg+xml'],
    ['/brand/favicon-32.png', 'image/png'],
    ['/assets/mono.woff2', 'font/woff2'],
    ['/licenses/Lucide-LICENSE.txt', 'text/plain; charset=utf-8'],
  ])('the favicon, font and licenses are served: %s', async (path, type) => {
    const response = await fetch(`${base}${path}`);
    expect([response.status, response.headers.get('content-type')]).toEqual([200, type]);
  });

  test('without a built web app, pages answer 503 and the API still works', async () => {
    const bare = createStargazeServer({
      root: join(FIXTURES, 'empty'),
      webDir: join(FIXTURES, 'no-such-dir'),
      version: '0',
      userDir: NO_USER_DIR,
    });
    const url = `http://${HOST}:${await bare.listen(0)}`;
    try {
      expect((await fetch(`${url}/`)).status).toBe(503);
      expect((await fetch(`${url}/api/health`)).status).toBe(200);
    } finally {
      await bare.close();
    }
  });
});

test('listens on the loopback interface only', async () => {
  const address = stargaze.server.address();
  expect(typeof address === 'object' && address?.address).toBe('127.0.0.1');
  // When this machine has a network address, connecting through it must be refused.
  const external = Object.values(networkInterfaces())
    .flat()
    .find((info) => info && info.family === 'IPv4' && !info.internal);
  if (!external) return;
  const port = typeof address === 'object' && address ? address.port : 0;
  const outcome = await new Promise<string>((resolve) => {
    const socket = connect({ host: external.address, port, timeout: 2000 });
    socket.once('connect', () => {
      socket.destroy();
      resolve('connected');
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve('timeout');
    });
    socket.once('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? 'error'));
  });
  expect(outcome).not.toBe('connected');
});

test('refresh() re-reads the project', () => {
  const before = stargaze.model();
  stargaze.refresh();
  expect(stargaze.model()).not.toBe(before);
  expect(stargaze.model().summary).toEqual(before.summary);
});
