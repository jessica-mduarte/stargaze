// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/preact';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { LiveContext } from '../../web/src/api/hooks.js';
import { LiveData } from '../../web/src/api/live.js';
import { ChangePage } from '../../web/src/pages/change.js';
import { HomePage } from '../../web/src/pages/home.js';

/*
 * The home page and change pages fed by a real server on the `groups` fixture, where
 * `add-login` belongs to groups `v1` and `accounts`.
 */

const fixtures = join(import.meta.dirname, '..', 'fixtures');
const servers: StargazeServer[] = [];
const bases: Record<string, string> = {};
let webDir: string;

beforeAll(async () => {
  webDir = mkdtempSync(join(tmpdir(), 'stargaze-web-'));
  writeFileSync(join(webDir, 'index.html'), '<!doctype html>');
  for (const fixture of ['groups', 'sample']) {
    const server = createStargazeServer({
      root: join(fixtures, fixture),
      webDir,
      version: '0',
      userDir: join(fixtures, 'empty', 'openspec', 'specs'),
    });
    servers.push(server);
    bases[fixture] = `http://${HOST}:${await server.listen(0)}`;
  }
});

afterAll(async () => {
  for (const server of servers) await server.close();
  rmSync(webDir, { recursive: true, force: true });
});

afterEach(cleanup);

function renderPage(fixture: string, page: preact.JSX.Element) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: (path) => getJson(bases[fixture] + path),
  });
  return render(<LiveContext.Provider value={live}>{page}</LiveContext.Provider>);
}

/** Node's HTTP client: happy-dom's fetch applies browser cross-origin rules. */
function getJson(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    get(url, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => (body += chunk));
      response.on('end', () => {
        if (response.statusCode === 200) resolve(JSON.parse(body));
        else reject(new Error(`${url}: ${response.statusCode}`));
      });
    }).on('error', reject);
  });
}

const tags = (container: HTMLElement) =>
  [...within(container).getByRole('list', { name: 'Groups' }).querySelectorAll('a')].map((link) => [
    link.textContent,
    link.getAttribute('href'),
  ]);

test('spec scenario: a change in two groups shows both tags on its home row, each linking to its group', async () => {
  renderPage('groups', <HomePage />);
  await screen.findByRole('heading', { name: 'Groups' });
  const login = document.querySelector<HTMLElement>('[data-change="add-login"]')!;
  expect(tags(login)).toEqual([
    ['v1', '/groups/v1'],
    ['accounts', '/groups/accounts'],
  ]);
  const profile = document.querySelector<HTMLElement>('[data-change="add-profile"]')!;
  expect(tags(profile)).toEqual([['accounts', '/groups/accounts']]);
});

test('spec scenario: the change page shows the same tags', async () => {
  renderPage('groups', <ChangePage id="add-login" />);
  const heading = await screen.findByRole('heading', { level: 1, name: 'add-login' });
  expect(tags(heading.closest('header')!)).toEqual([
    ['v1', '/groups/v1'],
    ['accounts', '/groups/accounts'],
  ]);
});

test('an archived member shows its tag on its history page', async () => {
  renderPage('groups', <ChangePage id="2026-11-02-add-signup" archived />);
  const heading = await screen.findByRole('heading', { level: 1, name: 'add-signup' });
  expect(tags(heading.closest('header')!)).toEqual([['v1', '/groups/v1']]);
});

test('spec scenario: without a groups file no change shows a group tag', async () => {
  renderPage('sample', <HomePage />);
  await screen.findByRole('region', { name: 'Active changes' });
  expect(document.querySelectorAll('[data-change]').length).toBeGreaterThan(0);
  expect(screen.queryByRole('list', { name: 'Groups' })).toBeNull();
  cleanup();

  renderPage('sample', <ChangePage id="add-login" />);
  await screen.findByRole('heading', { level: 1, name: 'add-login' });
  expect(screen.queryByRole('list', { name: 'Groups' })).toBeNull();
});
