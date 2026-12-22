import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import type { UsageOverview } from '../../src/server/usage.js';
import { appendJsonLines } from '../../src/stargaze/jsonl.js';
import { usagePath, type UsageRecord } from '../../src/stargaze/usage.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const FAKE = join(import.meta.dirname, '..', 'stargaze', 'fake-claude.mjs');
const ARCHIVED = '2026-11-02-add-signup';

let root: string;
let stargaze: StargazeServer;
let base: string;

const project = () => join(root, 'openspec');
const dir = (id: string) =>
  join(project(), 'changes', ...(id === ARCHIVED ? ['archive', id] : [id]));

const record = (overrides: Partial<UsageRecord>): UsageRecord => ({
  at: '2026-12-01T10:00:00.000Z',
  agent: 'claude',
  sessionId: 's1',
  input: 1000,
  output: 100,
  cacheRead: 5000,
  cacheWrite: 10,
  ...overrides,
});
const NONE = { input: null, output: null, cacheRead: null, cacheWrite: null };

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-usage-api-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.0.0',
    userDir: join(FIXTURES, 'empty', 'openspec', 'specs'),
    home: root,
    deliveryGapMs: 0,
    claudeCli: { file: process.execPath, prefix: [FAKE] },
    session: { mcpPollMs: 20, stopGraceMs: 500 },
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
});

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
});

const get = async (query = '') =>
  (await (await fetch(`${base}/api/usage${query}`)).json()) as UsageOverview;

function fill() {
  appendJsonLines(usagePath(dir('add-login')), [
    record({}),
    record({ at: '2026-12-02T10:00:00.000Z', cacheWrite: null }),
    record({ at: '2026-12-03T10:00:00.000Z', sessionId: 's2', agent: 'opencode', ...NONE }),
  ]);
  appendJsonLines(usagePath(dir(ARCHIVED)), [record({ at: '2026-10-31T10:00:00.000Z' })]);
  appendJsonLines(usagePath(project()), [record({ at: '2026-12-04T10:00:00.000Z' })]);
}

test('totals per change and session, newest first, with archived changes and no-change turns', async () => {
  fill();
  const { usage, changes, warnings } = await get();
  expect(warnings).toEqual([]);
  expect(usage.map((item) => item.change)).toEqual([
    null,
    { id: 'add-login', name: 'add-login', archived: false },
    { id: ARCHIVED, name: 'add-signup', archived: true },
  ]);
  const both = { input: 2000, output: 200, cacheRead: 10000, cacheWrite: 10 };
  expect(usage[1]).toEqual({
    change: changes[0],
    turns: 3,
    reported: 2,
    usage: both,
    lastAt: '2026-12-03T10:00:00.000Z',
    sessions: [
      {
        sessionId: 's2',
        turns: 1,
        reported: 0,
        usage: null,
        lastAt: '2026-12-03T10:00:00.000Z',
      },
      { sessionId: 's1', turns: 2, reported: 2, usage: both, lastAt: '2026-12-02T10:00:00.000Z' },
    ],
  });
  expect(changes.map((change) => change.id)).toEqual(['add-login', ARCHIVED]);
});

test('filters by change or by turns without one; the filter keeps listing every change', async () => {
  fill();
  const login = await get('?change=add-login');
  expect(login.usage.map((item) => item.change?.id)).toEqual(['add-login']);
  expect(login.changes).toHaveLength(2);
  expect((await get(`?change=${ARCHIVED}`)).usage).toHaveLength(1);
  expect((await get('?change=-')).usage.map((item) => item.change)).toEqual([null]);
});

test('spec scenario: a corrupt line is skipped with a warning; the others count', async () => {
  fill();
  appendFileSync(usagePath(dir('add-login')), 'not json\n');
  const { usage, warnings } = await get('?change=add-login');
  expect(usage[0]!.turns).toBe(3);
  expect(warnings).toEqual([
    {
      path: 'openspec/changes/add-login/.stargaze/usage.jsonl',
      message: 'Skipped one unreadable entry (line 4).',
    },
  ]);
});

test('without records there is nothing to show, and reading writes nothing', async () => {
  expect(await get()).toEqual({ usage: [], changes: [], warnings: [] });
  expect(existsSync(usagePath(project()))).toBe(false);
});

test('a dashboard session records an implement request on its change and a typed message apart', async () => {
  const post = (path: string, body: unknown) =>
    fetch(base + path, {
      method: 'POST',
      headers: {
        Origin: base,
        'X-Stargaze-Token': stargaze.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  await post('/api/session/lane-1/start', {});
  const created = await post('/api/requests', {
    kind: 'implement',
    change: 'add-login',
    continueAnyway: { reason: 'test' },
  });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: number };
  await post('/api/session/lane-1/message', { text: 'tokens' });
  const deadline = Date.now() + 5000;
  // The typed message may go before the request: the request waits until the session is free.
  while (!existsSync(usagePath(project())) || !existsSync(usagePath(dir('add-login')))) {
    if (Date.now() > deadline) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const line = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as UsageRecord;
  expect(line(usagePath(dir('add-login')))).toMatchObject({
    agent: 'claude',
    sessionId: 'fake-session',
    requestId: id,
    change: 'add-login',
    input: null,
  });
  const typed = line(usagePath(project()));
  expect(typed).toMatchObject({ input: 12000, output: 1500, cacheRead: 40000, cacheWrite: 300 });
  expect(typed).not.toHaveProperty('requestId');
  expect(typed).not.toHaveProperty('change');
});
