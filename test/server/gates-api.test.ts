import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Scope } from '../../src/core/project.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { GATES_FILE, recordSkip } from '../../src/stargaze/gates.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let root: string;
let stargaze: StargazeServer;
let base: string;
let events: Scope[][];

const settingsFile = () => join(root, ...GATES_FILE.split('/'));

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-gates-api-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  stargaze = createStargazeServer({ root, webDir: root, version: '0.0.0', userDir: NO_USER_DIR });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
  events = [];
  stargaze.onInvalidate((scopes) => events.push(scopes));
});

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
});

async function get(path: string) {
  const response = await fetch(base + path);
  return { status: response.status, body: await response.json() };
}

async function post(path: string, body: unknown) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: {
      Origin: base,
      'X-Stargaze-Token': stargaze.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test('spec scenario: no gates.yaml means both gates are enabled, and nothing is written', async () => {
  expect(await get('/api/gates')).toEqual({
    status: 200,
    body: { implement: true, archive: true },
  });
  expect(existsSync(settingsFile())).toBe(false);
});

test('spec scenario: turning the implement gate off writes gates.yaml and refreshes', async () => {
  const { status, body } = await post('/api/gates', { implement: false });
  expect(status).toBe(200);
  expect(body).toEqual({ implement: false, archive: true });
  const text = readFileSync(settingsFile(), 'utf8');
  expect(text).toMatch(/^implement: false$/m);
  expect(text).toMatch(/^archive: true$/m);
  expect(events).toEqual([['gates']]);
  expect((await get('/api/gates')).body).toEqual({ implement: false, archive: true });
  // The gate is then never checked.
  expect((await post('/api/requests', { kind: 'implement', change: 'add-export' })).status).toBe(
    201,
  );
});

test('spec scenario: an invalid settings file leaves both gates enabled with a warning naming it', async () => {
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  for (const text of ['implement: [oops', 'implement: maybe\n', '- implement\n']) {
    writeFileSync(settingsFile(), text);
    const { body } = await get('/api/gates');
    expect(body).toMatchObject({ implement: true, archive: true });
    expect(body.warning).toContain(GATES_FILE);
  }
  // An enabled gate still refuses.
  expect((await post('/api/requests', { kind: 'implement', change: 'add-export' })).status).toBe(
    409,
  );
  // Saving from the page replaces the broken file.
  expect((await post('/api/gates', { archive: false })).body).toEqual({
    implement: true,
    archive: false,
  });
  expect((await get('/api/gates')).body).toEqual({ implement: true, archive: false });
});

test('a missing key means enabled', async () => {
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  writeFileSync(settingsFile(), 'archive: false\n');
  expect((await get('/api/gates')).body).toEqual({ implement: true, archive: false });
});

test('POST /api/gates validates its body', async () => {
  expect((await post('/api/gates', {})).status).toBe(400);
  expect((await post('/api/gates', { implement: 'no' })).status).toBe(400);
  expect(existsSync(settingsFile())).toBe(false);
});

test('each change carries its phase, gates and skip mark, in the list and on its own', async () => {
  // add-export: planned, no work, never reviewed; approve it to reach Approved.
  await post('/api/changes/add-export/reviews/decision', {
    scope: { type: 'change' },
    status: 'approved',
  });
  const { body } = await get('/api/project');
  const phases = Object.fromEntries(
    body.changes.map((change: { id: string; phase: string }) => [change.id, change.phase]),
  );
  expect(phases).toMatchObject({
    'add-search': 'planning',
    'lean-change': 'in-review',
    'add-export': 'approved',
    'add-login': 'applying',
    'add-profile': 'ready-to-archive',
    'unknown-schema': 'planning',
  });

  const login = body.changes.find((change: { id: string }) => change.id === 'add-login');
  expect(login).toMatchObject({
    phase: 'applying',
    review: 'none',
    gateSkipped: false,
    gates: {
      implement: { open: false, missing: ['The plan is not approved yet'] },
      archive: { open: false, missing: ['7 tasks are not done', 'The plan is not approved yet'] },
    },
  });

  const exportChange = (await get('/api/changes/add-export')).body;
  expect(exportChange).toMatchObject({
    phase: 'approved',
    review: 'approved',
    gateSkipped: false,
    gates: { implement: { open: true, missing: [] } },
  });

  recordSkip(join(root, 'openspec', 'changes', 'add-login'), {
    gate: 'archive',
    missing: ['7 tasks are not done'],
  });
  expect((await get('/api/changes/add-login')).body.gateSkipped).toBe(true);
});

test('archived changes carry no phase', async () => {
  const { body } = await get('/api/history/2026-11-02-add-signup');
  expect(body.phase).toBeUndefined();
});
