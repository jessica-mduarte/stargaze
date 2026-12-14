import { appendFileSync, cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { MAX_RESULTS } from '../../src/server/logs.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { appendEntries, logPath, type LogEntry } from '../../src/stargaze/logs.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const ARCHIVED = '2026-11-02-add-signup';

let root: string;
let stargaze: StargazeServer;
let base: string;

const dir = (id: string) =>
  join(root, 'openspec', 'changes', ...(id === ARCHIVED ? ['archive', id] : [id]));

const entry = (overrides: Partial<LogEntry>): LogEntry => ({
  v: 1,
  type: 'task-complete',
  source: 'watcher',
  taskId: '1.1',
  taskText: 'A task',
  section: '1. Work',
  at: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-logs-api-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  stargaze = createStargazeServer({ root, webDir: root, version: '0.0.0', userDir: NO_USER_DIR });
  base = `http://${HOST}:${await stargaze.listen(0)}`;

  appendEntries(dir('add-login'), [
    entry({
      taskId: '2.1',
      taskText: 'Add routes',
      at: '2026-12-01T10:00:00.000Z',
      files: [
        { path: 'src/routes.ts', status: 'modified', added: 40, removed: 5 },
        { path: 'src/auth.ts', status: 'added', added: 60, removed: 0 },
      ],
      totals: { files: 2, added: 100, removed: 5 },
    }),
    entry({
      type: 'note',
      source: 'agent',
      taskId: '2.1',
      taskText: 'Add routes',
      note: 'Used bcrypt',
      at: '2026-12-01T10:01:00.000Z',
    }),
    entry({
      taskId: '2.2',
      taskText: 'Rename helpers',
      at: '2026-12-02T09:00:00.000Z',
      files: [
        {
          path: 'src/helpers.ts',
          status: 'renamed',
          from: 'src/old-routes.ts',
          added: 0,
          removed: 0,
        },
      ],
      totals: { files: 1, added: 0, removed: 0 },
    }),
  ]);
  appendEntries(dir('add-search'), [
    entry({
      taskText: 'Search index',
      at: '2026-12-03T09:00:00.000Z',
      files: [{ path: 'src/search.ts', status: 'added', added: 10, removed: 0 }],
    }),
  ]);
  // The fixture's own archived log is replaced by one entry these tests know.
  rmSync(logPath(dir(ARCHIVED)));
  appendEntries(dir(ARCHIVED), [
    entry({
      taskText: 'Signup form',
      at: '2026-10-31T09:00:00.000Z',
      files: [{ path: 'src/routes.ts', status: 'modified', added: 3, removed: 1 }],
    }),
  ]);
});

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
});

async function get(path: string) {
  const response = await fetch(base + path);
  return { status: response.status, body: await response.json() };
}

test("a change's log lists its entries in order, with warnings for unreadable lines", async () => {
  appendFileSync(logPath(dir('add-login')), 'not json\n');
  const { status, body } = await get('/api/changes/add-login/log');
  expect(status).toBe(200);
  expect(body.entries.map((item: LogEntry) => [item.type, item.taskId])).toEqual([
    ['task-complete', '2.1'],
    ['note', '2.1'],
    ['task-complete', '2.2'],
  ]);
  expect(body.entries[0].totals).toEqual({ files: 2, added: 100, removed: 5 });
  expect(body.warnings).toEqual([
    {
      path: 'openspec/changes/add-login/.stargaze/log.jsonl',
      message: 'Skipped one unreadable entry (line 4).',
    },
  ]);
});

test('a change without a log has an empty one, and reading it writes nothing', async () => {
  const { status, body } = await get('/api/changes/add-profile/log');
  expect(status).toBe(200);
  expect(body).toEqual({ entries: [], warnings: [] });
  expect(existsSync(join(dir('add-profile'), '.stargaze'))).toBe(false);
});

test('archived logs are served under history; unknown changes are 404', async () => {
  const archived = await get(`/api/history/${ARCHIVED}/log`);
  expect(archived.status).toBe(200);
  expect(archived.body.entries.map((item: LogEntry) => item.taskText)).toEqual(['Signup form']);
  expect((await get(`/api/changes/${ARCHIVED}/log`)).status).toBe(404);
  expect((await get('/api/history/add-login/log')).status).toBe(404);
  expect((await get('/api/changes/no-such/log')).status).toBe(404);
});

test('spec scenario: searching for a file path finds every entry that touched it, with its change and task', async () => {
  const { status, body } = await get('/api/logs?q=routes.ts');
  expect(status).toBe(200);
  expect(
    body.results.map((result: { change: { id: string }; entry: LogEntry }) => [
      result.change.id,
      result.entry.taskText,
    ]),
  ).toEqual([
    // Newest first; the rename matches by its old path.
    ['add-login', 'Rename helpers'],
    ['add-login', 'Add routes'],
    [ARCHIVED, 'Signup form'],
  ]);
  expect(body.results[2].change).toEqual({ id: ARCHIVED, name: 'add-signup', archived: true });
  expect(body.truncated).toBe(false);
});

test('search covers task text and notes, ignores case, and filters by change', async () => {
  const byText = await get('/api/logs?q=SEARCH%20index');
  expect(byText.body.results.map((result: { entry: LogEntry }) => result.entry.taskText)).toEqual([
    'Search index',
  ]);
  const byNote = await get('/api/logs?q=bcrypt');
  expect(byNote.body.results.map((result: { entry: LogEntry }) => result.entry.note)).toEqual([
    'Used bcrypt',
  ]);
  const filtered = await get('/api/logs?q=routes.ts&change=add-login');
  expect(filtered.body.results).toHaveLength(2);
  const all = await get('/api/logs?change=add-search');
  expect(all.body.results).toHaveLength(1);
  expect((await get('/api/logs?q=nothing-like-this')).body.results).toEqual([]);
  // The change filter lists every change that has a log.
  expect(all.body.changes.map((change: { id: string }) => change.id).sort()).toEqual(
    [ARCHIVED, 'add-login', 'add-search'].sort(),
  );
});

test(`a search lists at most ${MAX_RESULTS} entries, the newest, and says it was cut`, async () => {
  appendEntries(
    dir('add-profile'),
    Array.from({ length: MAX_RESULTS + 5 }, (_, index) =>
      entry({
        taskText: `Bulk ${index}`,
        at: new Date(Date.UTC(2027, 0, 1, 0, index)).toISOString(),
      }),
    ),
  );
  const { body } = await get('/api/logs?q=bulk');
  expect(body.results).toHaveLength(MAX_RESULTS);
  expect(body.truncated).toBe(true);
  expect(body.results[0].entry.taskText).toBe(`Bulk ${MAX_RESULTS + 4}`);
});
