import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  appendEntries,
  logPath,
  readLog,
  taskKey,
  totalsOf,
  type LogEntry,
} from '../../src/stargaze/logs.js';

let changeDir: string;
beforeEach(() => {
  changeDir = mkdtempSync(join(tmpdir(), 'stargaze-logs-'));
});
afterEach(() => rmSync(changeDir, { recursive: true, force: true }));

const entry = (overrides: Partial<LogEntry> = {}): LogEntry => ({
  v: 1,
  type: 'task-complete',
  source: 'watcher',
  taskId: '2.1',
  taskText: 'Add routes',
  section: '2. API',
  at: '2026-12-14T10:00:00.000Z',
  ...overrides,
});

test('a change without a log has no entries, no warnings, and nothing is created by reading', () => {
  expect(readLog(changeDir)).toEqual({ entries: [], warnings: [] });
  expect(existsSync(join(changeDir, '.stargaze'))).toBe(false);
});

test('entries are appended as one JSON line each and read back in order', () => {
  const files = [
    { path: 'src/routes.ts', status: 'modified' as const, added: 40, removed: 5 },
    { path: 'src/auth.ts', status: 'added' as const, added: 60, removed: 0 },
  ];
  appendEntries(changeDir, [entry({ files, totals: totalsOf(files) })]);
  appendEntries(changeDir, [
    entry({ taskId: '2.2', taskText: 'Add tests', at: '2026-12-14T10:05:00.000Z' }),
    entry({ taskId: '2.3', taskText: 'Docs', sharedWith: '2.2', at: '2026-12-14T10:05:00.000Z' }),
  ]);
  const text = readFileSync(logPath(changeDir), 'utf8');
  expect(text.endsWith('\n')).toBe(true);
  expect(text.split('\n').filter(Boolean)).toHaveLength(3);
  const { entries, warnings } = readLog(changeDir);
  expect(warnings).toEqual([]);
  expect(entries.map((item) => item.taskId)).toEqual(['2.1', '2.2', '2.3']);
  expect(entries[0]!.totals).toEqual({ files: 2, added: 100, removed: 5 });
  expect(entries[2]!.sharedWith).toBe('2.2');
});

test('appending never rewrites earlier lines', () => {
  appendEntries(changeDir, [entry()]);
  const before = readFileSync(logPath(changeDir), 'utf8');
  appendEntries(changeDir, [entry({ type: 'note', source: 'agent', note: 'Used bcrypt' })]);
  expect(readFileSync(logPath(changeDir), 'utf8').startsWith(before)).toBe(true);
});

test('spec scenario: a corrupted line is skipped with one warning and the other entries are kept', () => {
  appendEntries(changeDir, [entry({ taskId: '1.1' })]);
  appendFileSync(logPath(changeDir), '{"v":1,"type":"task-comp\n');
  appendEntries(changeDir, [entry({ taskId: '1.2' })]);
  const { entries, warnings } = readLog(changeDir, 'openspec/changes/add-login');
  expect(entries.map((item) => item.taskId)).toEqual(['1.1', '1.2']);
  expect(warnings).toEqual([
    {
      path: 'openspec/changes/add-login/.stargaze/log.jsonl',
      message: 'Skipped one unreadable entry (line 2).',
    },
  ]);
});

test('a line cut short at the end (no newline) does not swallow the next entry', () => {
  appendEntries(changeDir, [entry({ taskId: '1.1' })]);
  appendFileSync(logPath(changeDir), '{"v":1,"type":"task-comp');
  appendEntries(changeDir, [entry({ taskId: '1.2' })]);
  const { entries, warnings } = readLog(changeDir);
  expect(entries.map((item) => item.taskId)).toEqual(['1.1', '1.2']);
  expect(warnings[0]!.message).toBe('Skipped one unreadable entry (line 2).');
});

test('valid JSON that is not an entry, CRLF line endings and blank lines are handled', () => {
  const lines = [
    JSON.stringify(entry({ taskId: '1.1' })),
    '',
    JSON.stringify({ v: 2, type: 'task-complete' }),
    JSON.stringify(
      entry({
        taskId: '1.2',
        files: [{ path: 'a', status: 'copied', added: 1, removed: 0 }] as never,
      }),
    ),
    '[]',
    JSON.stringify(entry({ taskId: null, taskText: 'Unnumbered', at: 'yesterday' })),
    JSON.stringify(
      entry({
        taskId: null,
        taskText: 'Binary',
        files: [{ path: 'logo.png', status: 'added', added: null, removed: null }],
      }),
    ),
  ];
  appendEntries(changeDir, []);
  expect(existsSync(logPath(changeDir))).toBe(false);
  appendEntries(changeDir, [entry()]);
  writeFileSync(logPath(changeDir), lines.join('\r\n') + '\r\n');
  const { entries, warnings } = readLog(changeDir);
  expect(entries.map((item) => item.taskId ?? item.taskText)).toEqual(['1.1', 'Binary']);
  expect(warnings[0]!.message).toBe('Skipped 4 unreadable entries (line 3, 4, 5, 6).');
});

test('a task is identified by its number, or else by its normalized text', () => {
  expect(taskKey({ id: '2.1', text: 'Add routes' })).toBe('2.1');
  expect(taskKey({ id: null, text: '  Add   Routes ' })).toBe('add routes');
  expect(taskKey(entry({ taskId: null, taskText: 'Add\troutes' }))).toBe('add routes');
});

test('totals skip binary files in line counts but count them as files', () => {
  expect(
    totalsOf([
      { path: 'a.ts', status: 'modified', added: 3, removed: 1 },
      { path: 'b.png', status: 'added', added: null, removed: null },
      { path: 'c.ts', status: 'renamed', from: 'old.ts', added: 0, removed: 0 },
    ]),
  ).toEqual({ files: 3, added: 3, removed: 1 });
});
