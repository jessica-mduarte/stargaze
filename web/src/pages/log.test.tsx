// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { EventSourceLike } from '../api/live';
import type { ChangeLogResponse, ActiveChangeResponse, LogEntry, Task } from '../api/types';
import { App } from '../app';
import { formatTime } from '../log/timeline';

/*
 * The change log timeline, rendered by the whole app (routes included) against a fake API.
 */

const source: EventSourceLike = { onopen: null, onmessage: null, onerror: null, close() {} };

function task(id: string | null, text: string, done: boolean, section = '2. API'): Task {
  return {
    file: 'tasks.md',
    line: 1,
    marker: done ? 'x' : '',
    done,
    inProgress: false,
    id,
    text,
    level: 0,
    section,
  };
}

function change(
  tasks: Task[],
  overrides: Partial<ActiveChangeResponse> = {},
): ActiveChangeResponse {
  return {
    phase: 'applying',
    gates: { implement: { open: true, missing: [] }, archive: { open: true, missing: [] } },
    gateSkipped: false,
    review: 'none',
    reviewRequest: null,
    impact: { specs: 0, added: 0, modified: 0, removed: 0, renamed: 0 },
    groups: [],
    id: 'add-login',
    name: 'add-login',
    archived: false,
    archivedOn: null,
    path: 'openspec/changes/add-login',
    lastModified: '2026-12-01T00:00:00.000Z',
    schema: { name: 'spec-driven', from: 'default', source: 'builtin' },
    artifacts: [],
    state: 'in-progress',
    progress: {
      completed: tasks.filter((item) => item.done).length,
      total: tasks.length,
      inProgress: 0,
    },
    tasks,
    sections: [],
    currentTask: null,
    deltas: [],
    files: [],
    warnings: [],
    ...overrides,
  };
}

function entry(overrides: Partial<LogEntry>): LogEntry {
  return {
    v: 1,
    type: 'task-complete',
    source: 'watcher',
    taskId: '2.1',
    taskText: 'Add routes',
    section: '2. API',
    at: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

let responses: Record<string, unknown>;
let calls: string[];

beforeEach(() => {
  calls = [];
  window.location.hash = '';
});
afterEach(cleanup);

function show(hash: string) {
  window.location.hash = hash;
  render(
    <App
      live={{
        connect: () => source,
        fetchJson: async (path) => {
          calls.push(path);
          if (path in responses) return responses[path];
          if (path === '/api/gates') return { implement: true, archive: true };
          if (path.startsWith('/api/requests')) return { requests: [] };
          if (path === '/api/setup') return { setup: false, folder: '/p', cli: true };
          if (path === '/api/project')
            return {
              name: 'sample',
              store: null,
              steering: true,
              summary: null,
              changes: [],
              warnings: [],
            };
          if (path.endsWith('/reviews'))
            return {
              rounds: [],
              change: { state: 'none', roundId: null, changedFiles: [], files: [] },
              artifacts: {},
              warnings: [],
            };
          throw new Error(`unexpected ${path}`);
        },
      }}
    />,
  );
}

const block = (key: string) => document.querySelector(`[data-task="${key}"]`) as HTMLElement;
const labels = (element: HTMLElement) =>
  within(element)
    .queryAllByRole('list', { name: 'Labels' })
    .map((list) => [...list.querySelectorAll('li')].map((item) => item.textContent));

const TASKS = [
  task('2.1', 'Add routes', true),
  task('2.2', 'Add tests', true),
  task('2.3', 'Document the routes', true),
  task('2.4', 'Rate limit', false),
  task('3.1', 'Migrate', true, '3. Data'),
];

const LOG: ChangeLogResponse = {
  entries: [
    entry({
      taskId: '2.1',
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
      note: 'Used bcrypt',
      at: '2026-12-01T10:02:00.000Z',
    }),
    entry({
      taskId: '2.2',
      taskText: 'Add tests',
      at: '2026-12-01T11:00:00.000Z',
      files: [
        { path: 'test/routes.test.ts', status: 'added', added: 12, removed: 0 },
        { path: 'docs/old.md', status: 'renamed', from: 'docs/routes.md', added: 1, removed: 1 },
        { path: 'logo.png', status: 'added', added: null, removed: null },
      ],
      totals: { files: 3, added: 13, removed: 1 },
    }),
    entry({
      taskId: '2.3',
      taskText: 'Document the routes',
      at: '2026-12-01T11:00:00.000Z',
      sharedWith: '2.2',
    }),
    entry({
      taskId: '2.4',
      taskText: 'Rate limit',
      at: '2026-12-01T12:00:00.000Z',
      noStats: 'no-git',
    }),
    entry({
      type: 'reconciled',
      source: 'startup',
      taskId: '3.1',
      taskText: 'Migrate',
      section: '3. Data',
      at: '2026-12-02T08:00:00.000Z',
    }),
    entry({ taskId: '2.1', at: '2026-12-02T09:00:00.000Z', noStats: 'git-error' }),
  ],
  warnings: [
    {
      path: 'openspec/changes/add-login/.stargaze/log.jsonl',
      message: 'Skipped one unreadable entry (line 4).',
    },
  ],
};

test('spec scenario: the log link on the change page opens the timeline, grouped by task', async () => {
  responses = { '/api/changes/add-login': change(TASKS), '/api/changes/add-login/log': LOG };
  show('#/changes/add-login');
  fireEvent.click(await screen.findByRole('link', { name: 'Implementation log' }));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Implementation log: add-login' }),
  ).toBeTruthy();
  expect(window.location.hash).toBe('#/changes/add-login/log');
  // One block per task, in the tasks file's order, each with its own completions.
  expect(
    [...document.querySelectorAll('[data-task]')].map((item) => item.getAttribute('data-task')),
  ).toEqual(['2.1', '2.2', '2.3', '2.4', '3.1']);
  expect(
    within(block('2.1'))
      .getAllByRole('listitem')
      .filter((item) => item.hasAttribute('data-entry')),
  ).toHaveLength(2);
  // Totals: files counted once by path, lines summed over the completions.
  expect(document.querySelector('[data-totals]')!.textContent).toBe(
    '6 completions · 5 files, +113 −6',
  );
  expect(within(block('2.1')).getByText(/2 files, \+100 −5/, { selector: 'p' })).toBeTruthy();
  expect(screen.getByRole('list', { name: 'Warnings' }).textContent).toContain(
    'Skipped one unreadable entry',
  );
});

test('each label: reopened, shared statistics, no git, git failed, completed while closed', async () => {
  responses = { '/api/changes/add-login': change(TASKS), '/api/changes/add-login/log': LOG };
  show('#/changes/add-login/log');
  await screen.findByRole('heading', { level: 1 });
  // 2.1 was completed, then checked again later: the first completion is reopened.
  expect(labels(block('2.1'))).toEqual([['Reopened'], ['Statistics unavailable: git failed']]);
  expect(labels(block('2.2'))).toEqual([]);
  expect(labels(block('2.3'))).toEqual([
    ['Checked in the same save as 2.2; its statistics cover both'],
  ]);
  // 2.4 is unchecked now, so its only completion is reopened.
  expect(labels(block('2.4'))).toEqual([['Reopened', 'Statistics need git']]);
  expect(labels(block('3.1'))).toEqual([['Completed while the dashboard was closed']]);
  // Task names read with a space after the number, and a task whose only completion has
  // no statistics of its own shows no totals (not "0 files").
  expect(block('2.3').querySelector('h2')!.textContent).toBe('2.3 Document the routes');
  expect(block('2.3').textContent).not.toContain('0 files');
  expect(block('3.1').textContent).not.toContain('0 files');
  expect(block('2.2').textContent).toContain('2. API · 3 files, +13 −1');
});

test('files show status, rename, line counts and binary files; notes show on the completion before them', async () => {
  responses = { '/api/changes/add-login': change(TASKS), '/api/changes/add-login/log': LOG };
  show('#/changes/add-login/log');
  await screen.findByRole('heading', { level: 1 });
  const files = within(block('2.2')).getByRole('list', { name: 'Files' });
  expect([...files.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
    'A test/routes.test.ts +12 −0',
    'R docs/routes.md → docs/old.md +1 −1',
    'A logo.png (binary)',
  ]);
  const [first] = within(block('2.1'))
    .getAllByRole('listitem')
    .filter((item) => item.hasAttribute('data-entry'));
  expect(first!.querySelector('[data-note]')!.textContent).toBe(
    `Note (${formatTime('2026-12-01T10:02:00.000Z')}): Used bcrypt`,
  );
  expect(first!.textContent).toContain(formatTime('2026-12-01T10:00:00.000Z'));
});

test('a note without a completion, and entries for a task no longer in the file, are still shown', async () => {
  responses = {
    '/api/changes/add-login': change([task('2.1', 'Add routes', false)]),
    '/api/changes/add-login/log': {
      entries: [
        entry({ type: 'note', source: 'agent', note: 'Starting with the router' }),
        entry({ taskId: '9.9', taskText: 'Dropped task', at: '2026-12-03T00:00:00.000Z' }),
      ],
      warnings: [],
    },
  };
  show('#/changes/add-login/log');
  await screen.findByRole('heading', { level: 1 });
  expect(block('2.1').querySelector('[data-note]')!.textContent).toContain(
    'Starting with the router',
  );
  expect(block('9.9').textContent).toContain('no longer in the tasks file');
  expect(labels(block('9.9'))).toEqual([]);
});

test('an empty log explains when entries appear', async () => {
  responses = {
    '/api/changes/add-login': change(TASKS),
    '/api/changes/add-login/log': { entries: [], warnings: [] },
  };
  show('#/changes/add-login/log');
  expect(
    await screen.findByText(
      /A task is logged when it is checked off while the dashboard is running/,
    ),
  ).toBeTruthy();
  expect(document.querySelector('[data-totals]')).toBeNull();
});

test('a missing change shows the error', async () => {
  responses = {};
  show('#/changes/no-such/log');
  await waitFor(() => expect(screen.getByText(/Could not load this log/)).toBeTruthy());
});
