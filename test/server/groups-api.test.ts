import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { GROUPS_FILE } from '../../src/core/groups.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let webDir: string;
const servers: StargazeServer[] = [];
const bases: Record<string, string> = {};

beforeAll(async () => {
  webDir = mkdtempSync(join(tmpdir(), 'stargaze-web-'));
  writeFileSync(join(webDir, 'index.html'), '<!doctype html>');
  for (const fixture of ['groups', 'groups-broken', 'sample']) {
    const server = createStargazeServer({
      root: join(FIXTURES, fixture),
      webDir,
      version: '0.0.0',
      userDir: NO_USER_DIR,
    });
    servers.push(server);
    bases[fixture] = `http://${HOST}:${await server.listen(0)}`;
  }
});

afterAll(async () => {
  for (const server of servers) await server.close();
  rmSync(webDir, { recursive: true, force: true });
});

async function get(fixture: string, path: string) {
  const response = await fetch(bases[fixture] + path);
  return { status: response.status, body: await response.json() };
}

test('GET /api/groups: every group with members, progress and current change', async () => {
  const { status, body } = await get('groups', '/api/groups');
  expect(status).toBe(200);
  expect(body.exists).toBe(true);
  expect(body.warnings).toEqual([]);
  expect(body.groups.map((group: { id: string }) => group.id)).toEqual(['v1', 'accounts']);
  expect(body.groups[0]).toMatchObject({
    title: 'Stargaze v1',
    description: 'First public version',
    done: 1,
    tasks: { completed: 12, total: 18 },
    current: 'add-login',
  });
  expect(
    body.groups[0].members.map((m: { name: string; state: string }) => [m.name, m.state]),
  ).toEqual([
    ['add-signup', 'archived'],
    ['add-login', 'in-progress'],
    ['add-search', 'planned'],
  ]);
});

test('GET /api/groups/:id: one group; an unknown id is 404', async () => {
  const { status, body } = await get('groups', '/api/groups/accounts');
  expect(status).toBe(200);
  expect(body).toMatchObject({ id: 'accounts', title: 'Accounts', done: 1, current: 'add-login' });
  expect(await get('groups', '/api/groups/nope')).toEqual({
    status: 404,
    body: { error: 'No group named "nope"' },
  });
});

test('project and change responses carry the group ids of each change', async () => {
  const project = await get('groups', '/api/project');
  const tags = Object.fromEntries(
    project.body.changes.map((change: { id: string; groups: string[] }) => [
      change.id,
      change.groups,
    ]),
  );
  expect(tags).toEqual({ 'add-login': ['v1', 'accounts'], 'add-profile': ['accounts'] });

  expect((await get('groups', '/api/changes/add-login')).body.groups).toEqual(['v1', 'accounts']);
  expect((await get('groups', '/api/history/2026-11-02-add-signup')).body.groups).toEqual(['v1']);
  // The older archive of the same name is not the member.
  expect((await get('groups', '/api/history/2026-10-01-add-signup')).body.groups).toEqual([]);
});

test('no groups file: no groups, no warnings, and no change has a group', async () => {
  expect((await get('sample', '/api/groups')).body).toEqual({
    exists: false,
    groups: [],
    warnings: [],
  });
  const project = await get('sample', '/api/project');
  expect(
    project.body.changes.every((change: { groups: string[] }) => change.groups.length === 0),
  ).toBe(true);
  expect((await get('sample', '/api/changes/add-login')).body.groups).toEqual([]);
  expect((await get('sample', '/api/groups/v1')).status).toBe(404);
});

test('a change response carries its spec impact, as the home rows do', async () => {
  const project = await get('sample', '/api/project');
  const row = project.body.changes.find((change: { id: string }) => change.id === 'add-login');
  const change = await get('sample', '/api/changes/add-login');
  expect(change.body.impact).toEqual(row.impact);
  expect(change.body.impact.specs).toBeGreaterThan(0);
});

test('a broken groups file: a warning, no groups, and the rest of the API works', async () => {
  const { status, body } = await get('groups-broken', '/api/groups');
  expect(status).toBe(200);
  expect(body.exists).toBe(true);
  expect(body.groups).toEqual([]);
  expect(body.warnings).toHaveLength(1);
  expect(body.warnings[0]).toMatchObject({ path: GROUPS_FILE });
  expect(body.warnings[0].message).toMatch(/^Invalid YAML/);
  const project = await get('groups-broken', '/api/project');
  expect(project.status).toBe(200);
  expect(
    project.body.changes.map((change: { id: string; groups: string[] }) => [
      change.id,
      change.groups,
    ]),
  ).toEqual([['add-login', []]]);
  expect((await get('groups-broken', '/api/changes/add-login')).status).toBe(200);
});
