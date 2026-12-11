import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createSessionToken, injectToken, TOKEN_HEADER } from '../../src/server/guard.js';
import { sendJson } from '../../src/server/router.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');

let webDir: string;
let stargaze: StargazeServer;
let origin: string;
let writes = 0;

beforeAll(async () => {
  webDir = mkdtempSync(join(tmpdir(), 'stargaze-guard-'));
  writeFileSync(
    join(webDir, 'index.html'),
    '<!doctype html>\n<html>\n  <head>\n    <title>Stargaze</title>\n  </head>\n  <body></body>\n</html>\n',
  );
  stargaze = createStargazeServer({
    root: join(FIXTURES, 'sample'),
    webDir,
    version: '0',
    userDir: join(FIXTURES, 'empty', 'openspec', 'specs'),
    // Test-only route standing in for the POSTs that add-artifact-approvals adds.
    extraRoutes: (router) =>
      router.post('/api/test-write', ({ res }) => {
        writes += 1;
        sendJson(res, 200, { ok: true });
      }),
  });
  origin = `http://${HOST}:${await stargaze.listen(0)}`;
});

afterAll(async () => {
  await stargaze.close();
  rmSync(webDir, { recursive: true, force: true });
});

function post(headers: Record<string, string>, method = 'POST') {
  return fetch(`${origin}/api/test-write`, { method, headers });
}

describe('session token', () => {
  test('is injected into the page as a meta tag', async () => {
    const html = await (await fetch(`${origin}/`)).text();
    expect(html).toContain(`<meta name="stargaze-token" content="${stargaze.token}" />`);
    expect(html.indexOf('stargaze-token')).toBeLessThan(html.indexOf('</head>'));
  });

  test('is random for each run and safe inside an attribute', () => {
    const a = createSessionToken();
    expect(a).not.toBe(createSessionToken());
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test('a page without </head> still gets it', () => {
    expect(injectToken('<div></div>', 't')).toBe(
      '<meta name="stargaze-token" content="t" /><div></div>',
    );
  });
});

describe('POST guard', () => {
  test('the dashboard page (token and same origin) is allowed', async () => {
    const before = writes;
    const response = await post({ Origin: origin, [TOKEN_HEADER]: stargaze.token });
    expect(response.status).toBe(200);
    expect(writes).toBe(before + 1);
  });

  test.each([
    [
      'spec scenario: another origin, even with the token',
      () => ({
        Origin: 'https://evil.example',
        [TOKEN_HEADER]: stargaze.token,
      }),
    ],
    ['no token', () => ({ Origin: origin })],
    ['a wrong token', () => ({ Origin: origin, [TOKEN_HEADER]: 'x'.repeat(43) })],
    ['a token of a different length', () => ({ Origin: origin, [TOKEN_HEADER]: 'short' })],
    ['no Origin', () => ({ [TOKEN_HEADER]: stargaze.token })],
    [
      'a localhost origin instead of 127.0.0.1',
      () => ({
        Origin: origin.replace('127.0.0.1', 'localhost'),
        [TOKEN_HEADER]: stargaze.token,
      }),
    ],
    ['the "null" origin', () => ({ Origin: 'null', [TOKEN_HEADER]: stargaze.token })],
  ])('%s → 403 and nothing runs', async (_label, headers) => {
    const before = writes;
    const response = await post(headers());
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: 'Forbidden: request did not come from the dashboard page',
    });
    expect(writes).toBe(before);
  });

  test('other state-changing methods are guarded too', async () => {
    for (const method of ['PUT', 'DELETE', 'PATCH']) {
      expect((await post({}, method)).status).toBe(403);
    }
  });

  test('reading requests need no token', async () => {
    const response = await fetch(`${origin}/api/health`, {
      headers: { Origin: 'https://evil.example' },
    });
    expect(response.status).toBe(200);
  });
});

/** GET with a chosen Host header, which fetch does not allow setting. */
function getWithHost(host: string): Promise<number> {
  const { port } = new URL(origin);
  return new Promise((resolve, reject) => {
    const req = request(
      { host: HOST, port, path: '/api/health', headers: { Host: host } },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.once('error', reject);
    req.end();
  });
}

describe('Host check (DNS rebinding)', () => {
  test('127.0.0.1 and localhost with the server port are allowed', async () => {
    const { port } = new URL(origin);
    expect(await getWithHost(`127.0.0.1:${port}`)).toBe(200);
    expect(await getWithHost(`LOCALHOST:${port}`)).toBe(200);
  });

  test('a foreign domain pointed at 127.0.0.1 is refused, even for reads', async () => {
    const { port } = new URL(origin);
    expect(await getWithHost(`evil.example:${port}`)).toBe(403);
    expect(await getWithHost('evil.example')).toBe(403);
    expect(await getWithHost(`127.0.0.1:${Number(port) + 1}`)).toBe(403);
    expect(await getWithHost(`0.0.0.0:${port}`)).toBe(403);
  });
});
