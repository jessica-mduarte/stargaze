// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { EventSourceLike } from '../../web/src/api/live.js';
import type {
  ChangeUsage,
  LogChangeRef,
  LogEntry,
  LogSearchResponse,
  UsageResponse,
} from '../../web/src/api/types.js';
import { App } from '../../web/src/app.js';
import { entryMatches } from '../../src/server/logs.js';

/*
 * The project-wide logs page, rendered by the whole app against a fake API that searches
 * with the server's own matching rule.
 */

const source: EventSourceLike = { onopen: null, onmessage: null, onerror: null, close() {} };

const LOGIN: LogChangeRef = { id: 'add-login', name: 'add-login', archived: false };
const SIGNUP: LogChangeRef = { id: '2026-11-02-add-signup', name: 'add-signup', archived: true };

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

const ALL: { change: LogChangeRef; entry: LogEntry }[] = [
  {
    change: LOGIN,
    entry: entry({
      at: '2026-12-02T10:00:00.000Z',
      files: [
        { path: 'src/routes.ts', status: 'modified', added: 40, removed: 5 },
        { path: 'src/auth.ts', status: 'added', added: 60, removed: 0 },
      ],
      totals: { files: 2, added: 100, removed: 5 },
    }),
  },
  {
    change: LOGIN,
    entry: entry({
      type: 'note',
      source: 'agent',
      note: 'Used bcrypt',
      at: '2026-12-02T10:05:00.000Z',
    }),
  },
  {
    change: SIGNUP,
    entry: entry({
      taskId: '1.1',
      taskText: 'Signup form',
      at: '2026-10-31T09:00:00.000Z',
      files: [{ path: 'src/routes.ts', status: 'modified', added: 3, removed: 1 }],
      totals: { files: 1, added: 3, removed: 1 },
    }),
  },
];

let calls: string[];

function search(path: string): LogSearchResponse {
  const url = new URL(path, 'http://x');
  const query = url.searchParams.get('q') ?? '';
  const change = url.searchParams.get('change');
  const results = ALL.filter(
    (result) =>
      (change === null || result.change.id === change) && entryMatches(result.entry, query),
  ).sort((a, b) => b.entry.at.localeCompare(a.entry.at));
  return { results, truncated: false, changes: [LOGIN, SIGNUP], warnings: [] };
}

const counts = { input: 12000, output: 1500, cacheRead: 40000, cacheWrite: 300 };
const s1 = { turns: 2, reported: 2, usage: counts, lastAt: '2026-12-02T10:00:00.000Z' };
const s2 = { turns: 1, reported: 0, usage: null, lastAt: '2026-12-01T10:00:00.000Z' };
const USAGE: ChangeUsage[] = [
  {
    change: LOGIN,
    ...s1,
    turns: 3,
    sessions: [
      { sessionId: 'session-one', ...s1 },
      { sessionId: 'session-two', ...s2 },
    ],
  },
  { change: SIGNUP, ...s1, sessions: [{ sessionId: 'session-three', ...s1 }] },
  { change: null, ...s2, sessions: [{ sessionId: 'session-one', ...s2 }] },
];
let usageAnswer: UsageResponse;

beforeEach(() => {
  usageAnswer = { usage: USAGE, changes: [LOGIN, SIGNUP], warnings: [] };
  calls = [];
  window.location.hash = '#/logs';
});
afterEach(cleanup);

function show(fetchLogs: (path: string) => LogSearchResponse = search) {
  render(
    <App
      live={{
        connect: () => source,
        fetchJson: async (path) => {
          calls.push(path);
          if (path.startsWith('/api/logs')) return fetchLogs(path);
          if (path.startsWith('/api/usage')) {
            const change = new URL(path, 'http://x').searchParams.get('change');
            const usage = usageAnswer.usage.filter(
              (item) => change === null || (item.change?.id ?? '-') === change,
            );
            return { ...usageAnswer, usage };
          }
          if (path === '/api/setup') return { setup: false, folder: '/p', cli: true };
          if (path === '/api/project') {
            return {
              name: 'sample',
              store: null,
              steering: true,
              summary: null,
              changes: [],
              warnings: [],
            };
          }
          throw new Error(`unexpected ${path}`);
        },
      }}
    />,
  );
}

const rows = () =>
  [...document.querySelectorAll('[data-result]')].map((row) => row.querySelector('p')!.textContent);

async function type(text: string) {
  fireEvent.input(screen.getByRole('searchbox'), { target: { value: text } });
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
}

test('the navigation has a Logs entry; the page lists every entry, newest first', async () => {
  show();
  const link = await screen.findByRole('link', { name: 'Logs' });
  expect(link.getAttribute('aria-current')).toBe('page');
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(rows()).toEqual([
    'add-login · 2.1 Add routes',
    'add-login · 2.1 Add routes',
    'add-signup (archived) · 1.1 Signup form',
  ]);
  expect(screen.getByRole('status').textContent).toBe('3 entries');
  expect(screen.getByText('Used bcrypt')).toBeTruthy();
});

test('spec scenario: searching for a file path lists every entry that touched it, with change, task and the file', async () => {
  show();
  await waitFor(() => expect(rows()).toHaveLength(3));
  await type('routes.ts');
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(rows()).toEqual(['add-login · 2.1 Add routes', 'add-signup (archived) · 1.1 Signup form']);
  const [first, second] = document.querySelectorAll('[data-result]');
  expect(
    within(first as HTMLElement).getByRole('list', { name: 'Matching files' }).textContent,
  ).toBe('src/routes.ts');
  // Each result links to its change's log; archived changes to the history route.
  expect(
    within(first as HTMLElement)
      .getByRole('link', { name: 'add-login' })
      .getAttribute('href'),
  ).toBe('#/changes/add-login/log');
  expect(
    within(second as HTMLElement)
      .getByRole('link', { name: 'add-signup' })
      .getAttribute('href'),
  ).toBe('#/history/2026-11-02-add-signup/log');
  expect(calls).toContain('/api/logs?q=routes.ts');
});

test('typing is debounced: one search for a whole word', async () => {
  show();
  await waitFor(() => expect(rows()).toHaveLength(3));
  for (const text of ['b', 'bc', 'bcr', 'bcry', 'bcrypt']) {
    fireEvent.input(screen.getByRole('searchbox'), { target: { value: text } });
  }
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(calls.filter((path) => path.startsWith('/api/logs?q='))).toEqual(['/api/logs?q=bcrypt']);
});

test('the change filter narrows the list; no match says so', async () => {
  show();
  await waitFor(() => expect(rows()).toHaveLength(3));
  const select = screen.getByRole('combobox', { name: 'Change' });
  expect([...select.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
    'All changes',
    'add-login',
    'add-signup (archived)',
  ]);
  fireEvent.change(select, { target: { value: '2026-11-02-add-signup' } });
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(calls).toContain('/api/logs?change=2026-11-02-add-signup');
  await type('bcrypt');
  expect(await screen.findByText('No entries match.')).toBeTruthy();
});

test('a project without logs explains when entries appear; a cut list says so', async () => {
  show(() => ({ results: [], truncated: false, changes: [], warnings: [] }));
  expect(await screen.findByText(/No implementation logs yet/)).toBeTruthy();
  cleanup();
  show((path) => ({ ...search(path), truncated: true }));
  expect((await screen.findByRole('status')).textContent).toBe('Showing the newest 3 matches');
});

const usageRows = () =>
  [...document.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('th, td')].map((cell) => cell.textContent),
  );
async function showUsage() {
  show();
  const tab = await screen.findByRole('tab', { name: 'Usage' });
  expect(tab.getAttribute('aria-selected')).toBe('false');
  fireEvent.click(tab);
  expect(tab.getAttribute('aria-selected')).toBe('true');
}

test('the Usage view lists totals per change and per session, archived ones marked', async () => {
  await showUsage();
  await waitFor(() => expect(usageRows()).toHaveLength(7));
  const rows = usageRows();
  expect(rows[0]).toEqual(['add-login', '3 (1 not reported)', '12.0k', '1.5k', '40.3k']);
  expect(rows[1]![0]).toMatch(/^Session session- · 2026-12-02 /);
  expect(rows[1]!.slice(1)).toEqual(['2', '12.0k', '1.5k', '40.3k']);
  expect(rows[2]!.slice(1)).toEqual(['1', 'not reported by this agent']);
  expect(rows[3]![0]).toBe('add-signup (archived)');
  expect(rows[5]![0]).toBe('No change');
  expect(screen.getByRole('link', { name: 'add-signup' }).getAttribute('href')).toBe(
    '#/history/2026-11-02-add-signup',
  );
  // The logs view is one click away.
  fireEvent.click(screen.getByRole('tab', { name: 'Implementation logs' }));
  expect(await screen.findByRole('searchbox')).toBeTruthy();
});

test('the Usage view filters by change and by turns without one, and shows warnings', async () => {
  usageAnswer.warnings = [
    { path: 'x/usage.jsonl', message: 'Skipped one unreadable entry (line 4).' },
  ];
  await showUsage();
  const select = await screen.findByRole('combobox', { name: 'Change' });
  expect([...select.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
    'All changes',
    'add-login',
    'add-signup (archived)',
    'No change',
  ]);
  expect(screen.getByText(/Skipped one unreadable entry/)).toBeTruthy();
  fireEvent.change(select, { target: { value: 'add-login' } });
  await waitFor(() => expect(usageRows()).toHaveLength(3));
  expect(calls).toContain('/api/usage?change=add-login');
  fireEvent.change(select, { target: { value: '-' } });
  await waitFor(() => expect(usageRows()[0]![0]).toBe('No change'));
});

test('without recorded turns the Usage view explains when they appear', async () => {
  usageAnswer = { usage: [], changes: [], warnings: [] };
  await showUsage();
  expect(await screen.findByText(/No usage yet/)).toBeTruthy();
});
