// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type {
  ActiveChangeResponse,
  ArtifactStatus,
  Change,
  GateResult,
  Phase,
  ReviewState,
  ReviewsResponse,
  Task,
} from '../api/types';
import { ChangePage } from './change';

function artifact(
  id: string,
  status: ArtifactStatus['status'],
  requires: string[] = [],
  missing: string[] = [],
): ArtifactStatus {
  const generates = id === 'specs' ? 'specs/**/*.md' : `${id}.md`;
  return { id, generates, status, requires, missing };
}

function task(
  id: string,
  section: string,
  line: number,
  done: boolean,
  overrides: Partial<Task> = {},
): Task {
  return {
    file: 'tasks.md',
    line,
    marker: done ? 'x' : '',
    done,
    inProgress: false,
    id,
    text: `Task ${id}`,
    level: 0,
    section,
    ...overrides,
  };
}

const OPEN: GateResult = { open: true, missing: [] };

function change(overrides: Partial<ActiveChangeResponse>): ActiveChangeResponse {
  return {
    phase: 'planning',
    gates: { implement: OPEN, archive: OPEN },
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
    state: 'planning',
    progress: { completed: 0, total: 0, inProgress: 0 },
    tasks: [],
    sections: [],
    currentTask: null,
    deltas: [],
    files: [],
    warnings: [],
    ...overrides,
  };
}

/** The "Change in its second section" scenario: `1. Setup` 3/3, `2. Server` 1/4, 2.2 unchecked. */
const tasks = [
  task('1.1', '1. Setup', 3, true),
  task('1.2', '1. Setup', 4, true),
  task('1.3', '1. Setup', 5, true),
  task('2.1', '2. Server', 9, true),
  task('2.2', '2. Server', 10, false),
  task('2.3', '2. Server', 11, false, { inProgress: false }),
  task('2.4', '2. Server', 12, false),
  task('2.4.1', '2. Server', 13, false, { level: 1, inProgress: true, marker: '~' }),
];
const inProgress = change({
  phase: 'applying',
  state: 'in-progress',
  artifacts: [
    artifact('proposal', 'done'),
    artifact('specs', 'done', ['proposal']),
    artifact('design', 'done', ['proposal']),
    artifact('tasks', 'done', ['specs', 'design']),
  ],
  progress: { completed: 4, total: 8, inProgress: 1 },
  tasks,
  sections: [
    {
      file: 'tasks.md',
      heading: '1. Setup',
      completed: 3,
      total: 3,
      inProgress: false,
      complete: true,
    },
    {
      file: 'tasks.md',
      heading: '2. Server',
      completed: 1,
      total: 5,
      inProgress: true,
      complete: false,
    },
  ],
  currentTask: tasks[7]!,
  deltas: [
    {
      id: 'user-auth',
      path: 'openspec/changes/add-login/specs/user-auth/spec.md',
      added: [{ name: 'Login form', line: 5, scenarios: [] }],
      modified: [],
      removed: ['Basic auth'],
      renamed: [{ from: 'Session', to: 'Login session' }],
    },
  ],
});

/** The "Blocked artifact" scenario: tasks is blocked by design. */
const blocked = change({
  artifacts: [
    artifact('proposal', 'done'),
    artifact('specs', 'skipped', ['proposal']),
    artifact('design', 'ready', ['proposal']),
    artifact('tasks', 'blocked', ['specs', 'design'], ['design']),
  ],
});

let requested: string[];

let reviewState: ReviewState = 'none';

function reviewsResponse(state: ReviewState): ReviewsResponse {
  const summary = { state, roundId: null, changedFiles: [], files: [] };
  return { rounds: [], change: summary, artifacts: {}, warnings: [] };
}

function renderChange(response: Change | Error, archived = false) {
  requested = [];
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) => {
      requested.push(path);
      if (path === '/api/gates') return { implement: true, archive: true };
      if (path.startsWith('/api/requests')) return { requests: [] };
      if (path.endsWith('/reviews')) return reviewsResponse(reviewState);
      if (response instanceof Error) throw response;
      return response;
    },
  });
  return render(
    <LiveContext.Provider value={live}>
      <ChangePage id={archived ? '2026-11-02-add-login' : 'add-login'} archived={archived} />
    </LiveContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  reviewState = 'none';
});

test('spec scenario: a blocked artifact names the missing dependency', async () => {
  renderChange(blocked);
  const pipeline = await screen.findByRole('list', { name: 'Artifact pipeline' });
  const steps = [...pipeline.querySelectorAll('[data-artifact]')];
  expect(steps.map((step) => step.getAttribute('data-artifact'))).toEqual([
    'proposal',
    'specs',
    'design',
    'tasks',
  ]);
  const tasksStep = within(pipeline.querySelector('[data-artifact="tasks"]') as HTMLElement);
  expect(tasksStep.getByText('Blocked')).toBeTruthy();
  expect(tasksStep.getByText('Waiting for design')).toBeTruthy();
  expect(within(steps[1] as HTMLElement).getByText('Skipped')).toBeTruthy();
  expect(within(steps[2] as HTMLElement).getByText('Ready')).toBeTruthy();
  expect(screen.getByText('This change has no tasks yet.')).toBeTruthy();
  // Only the proposal exists so far.
  const documents = screen.getByRole('list', { name: 'Documents' });
  expect([...documents.querySelectorAll('a')].map((link) => link.textContent)).toEqual([
    'proposal',
  ]);
});

test('spec scenario: the first section is complete and the second is current', async () => {
  renderChange(inProgress);
  const setup = await screen.findByRole('region', { name: '1. Setup' });
  const server = screen.getByRole('region', { name: '2. Server' });

  expect(within(setup).getByText('Complete')).toBeTruthy();
  expect(within(setup).queryByText('Current')).toBeNull();
  expect(within(setup).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  expect(within(setup).getByText('3/3')).toBeTruthy();

  expect(server.getAttribute('aria-current')).toBe('step');
  expect(within(server).getByText('Current')).toBeTruthy();
  expect(within(server).queryByText('Complete')).toBeNull();
  expect(within(server).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('20');
  expect(within(server).getByText('1/5')).toBeTruthy();
});

test('tasks show done, in-progress and open states, with the current task highlighted', async () => {
  renderChange(inProgress);
  await screen.findByRole('region', { name: '2. Server' });
  const status = (id: string) =>
    document.querySelector(`[data-task="${id}"]`)?.getAttribute('data-status');
  expect(status('1.1')).toBe('done');
  expect(status('2.2')).toBe('not done');
  expect(status('2.4.1')).toBe('in progress');

  const current = document.querySelectorAll('[aria-current="true"]');
  expect(current).toHaveLength(1);
  expect(current[0]!.getAttribute('data-task')).toBe('2.4.1');
  expect(current[0]!.textContent).toContain('Current task');
  expect((current[0] as HTMLElement).style.marginLeft).toBe('1.5rem');
});

test('the current task is the first unchecked one when none is in progress', async () => {
  const next = change({
    ...inProgress,
    tasks: tasks.slice(0, 7),
    currentTask: tasks[4]!,
  });
  renderChange(next);
  await screen.findByRole('region', { name: '2. Server' });
  const current = document.querySelectorAll('[aria-current="true"]');
  expect(current).toHaveLength(1);
  expect(current[0]!.getAttribute('data-task')).toBe('2.2');
});

test('the delta summary lists requirements by operation', async () => {
  renderChange(inProgress);
  const delta = within(
    (await screen.findByText('user-auth', { selector: '[data-delta] a' })).closest(
      '[data-delta]',
    ) as HTMLElement,
  );
  expect(delta.getByText('Added (1)')).toBeTruthy();
  expect(delta.getByText('Login form')).toBeTruthy();
  expect(delta.getByText('Removed (1)')).toBeTruthy();
  expect(delta.getByText('Basic auth')).toBeTruthy();
  expect(delta.getByText('Session → Login session')).toBeTruthy();
  expect(delta.queryByText(/Modified/)).toBeNull();
  expect(delta.getByRole('link').getAttribute('href')).toContain(
    '/changes/add-login/docs/specs/user-auth/spec.md',
  );
});

test('documents are linked in schema order, delta specs where the specs artifact is', async () => {
  renderChange(inProgress);
  const documents = await screen.findByRole('list', { name: 'Documents' });
  const links = [...documents.querySelectorAll('a')];
  expect(links.map((link) => link.textContent)).toEqual([
    'proposal',
    'spec: user-auth',
    'design',
    'tasks',
  ]);
  expect(links[3]!.getAttribute('href')).toContain('/changes/add-login/docs/tasks.md');
  expect(links[3]!.getAttribute('title')).toBe('openspec/changes/add-login/tasks.md');
});

test('an archived change is read from history and marked read-only', async () => {
  renderChange(
    change({ ...inProgress, id: '2026-11-02-add-login', archived: true, archivedOn: '2026-11-02' }),
    true,
  );
  expect(await screen.findByText('Archived on 2026-11-02 (read-only)')).toBeTruthy();
  expect(requested.sort()).toEqual([
    '/api/history/2026-11-02-add-login',
    '/api/history/2026-11-02-add-login/reviews',
  ]);
  const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(within(crumbs).getByRole('link', { name: 'History' }).getAttribute('href')).toMatch(
    /\/history$/,
  );
  const link = screen.getByRole('link', { name: 'design' });
  expect(link.getAttribute('href')).toContain('/history/2026-11-02-add-login/docs/design.md');
});

test('an unknown change shows the error', async () => {
  renderChange(new Error('Change "add-login" not found'));
  expect(await screen.findByText(/Could not load this change/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Back to changes' })).toBeTruthy();
});

test('spec scenario: a change with an unknown schema still links its markdown files', async () => {
  renderChange(
    change({
      schema: { name: 'mystery', from: 'change', source: null },
      artifacts: [],
      files: ['notes.md', 'proposal.md'],
    }),
  );
  expect(await screen.findByText(/The schema "mystery" was not found/)).toBeTruthy();
  expect(screen.queryByText('No documents written yet.')).toBeNull();
  expect(screen.queryByRole('list', { name: 'Documents' })).toBeNull();
  const other = screen.getByRole('list', { name: 'Other files' });
  const links = within(other).getAllByRole('link');
  expect(links.map((link) => link.textContent)).toEqual(['notes.md', 'proposal.md']);
  expect(links[0]!.getAttribute('href')).toContain('/changes/add-login/docs/notes.md');
});

test('files outside the artifacts are listed once, under "Other files"', async () => {
  renderChange({
    ...inProgress,
    files: ['design.md', 'notes/ideas.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'],
  });
  const documents = await screen.findByRole('list', { name: 'Documents' });
  expect([...documents.querySelectorAll('a')].map((link) => link.textContent)).toEqual([
    'proposal',
    'spec: user-auth',
    'design',
    'tasks',
  ]);
  const other = screen.getByRole('list', { name: 'Other files' });
  expect(
    within(other)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['notes/ideas.md']);
});

test('spec scenario: the change page shows the review state, linking to the first document', async () => {
  for (const [state, label] of [
    ['none', 'Not reviewed'],
    ['pending', 'Awaiting review'],
    ['approved', 'Approved'],
    ['stale', 'Changed since approval'],
    ['changes-requested', 'Changes requested'],
  ] as const) {
    reviewState = state;
    renderChange(inProgress);
    const header = (await screen.findByRole('heading', { level: 1 })).closest('header')!;
    const badge = await waitFor(() => {
      const found = header.querySelector('[data-review]');
      expect(found).not.toBeNull();
      return found!;
    });
    expect([state, badge.textContent]).toEqual([state, label]);
    expect(badge.getAttribute('href')).toMatch(/\/changes\/add-login\/docs\/proposal\.md$/);
    cleanup();
  }
  expect(requested).toContain('/api/changes/add-login/reviews');
});

test('an archived change shows its final review state without a link', async () => {
  reviewState = 'approved';
  renderChange({ ...inProgress, archived: true, archivedOn: '2026-11-02' }, true);
  const header = (await screen.findByRole('heading', { level: 1 })).closest('header')!;
  await waitFor(() => expect(header.querySelector('[data-review]')?.textContent).toBe('Approved'));
  expect(header.querySelector('[data-review]')!.tagName).toBe('SPAN');
  expect(requested).toContain('/api/history/2026-11-02-add-login/reviews');
});

// add-workflow-phases 5.2: the phase track and the implement gate on the change page

const withPhase = (phase: Phase, gates: Partial<ActiveChangeResponse['gates']> = {}) =>
  change({
    ...inProgress,
    phase,
    gates: { implement: OPEN, archive: OPEN, ...gates },
    progress: { completed: 0, total: 8, inProgress: 0 },
  });

const NOT_APPROVED: GateResult = { open: false, missing: ['The plan is not approved yet'] };

let posts: { url: string; body: unknown }[];

beforeEach(() => {
  posts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    posts.push({ url: String(input), body: JSON.parse(String(init?.body ?? '{}')) });
    return new Response(JSON.stringify({ id: 7, state: 'sent' }), { status: 201 });
  });
});

test('spec scenario: the header shows the phase and a large track', async () => {
  renderChange(withPhase('applying'));
  const header = (await screen.findByRole('heading', { level: 1 })).closest('header')!;
  expect(within(header).getByRole('img', { name: 'Phase: Applying, 4 of 5' })).toBeTruthy();
  expect(within(header).getByText('Ready to archive')).toBeTruthy();
});

test('the next step of each phase is the primary button', async () => {
  renderChange(withPhase('approved'));
  const bar = await screen.findByRole('group', { name: 'Change actions' });
  const primary = [...bar.querySelectorAll('[data-primary]')].map((button) => button.textContent);
  expect(primary).toEqual(['Implement']);
});

test('spec scenario: Implement on an In review change shows the notice, then Continue anyway sends the reason', async () => {
  renderChange(withPhase('in-review', { implement: NOT_APPROVED }));
  const bar = await screen.findByRole('group', { name: 'Change actions' });
  fireEvent.click(within(bar).getByRole('button', { name: 'Implement' }));

  const notice = await screen.findByRole('region', {
    name: 'Implement waits for an approved plan',
  });
  expect(notice.textContent).toContain('The plan is not approved yet');
  expect(within(notice).getByRole('link', { name: 'Open the plan' })).toBeTruthy();
  expect(screen.queryByRole('form', { name: 'Implement' })).toBeNull();
  expect(posts).toEqual([]);

  fireEvent.input(within(notice).getByLabelText('Reason (optional)'), {
    target: { value: 'small fix, reviewed in the PR' },
  });
  fireEvent.click(within(notice).getByRole('button', { name: 'Continue anyway' }));
  const form = await screen.findByRole('form', { name: 'Implement' });
  expect(screen.queryByRole('region', { name: /waits for an approved plan/ })).toBeNull();
  fireEvent.click(within(form).getByRole('button', { name: 'Send to agent' }));
  await waitFor(() =>
    expect(posts[0]).toEqual({
      url: '/api/requests',
      body: {
        kind: 'implement',
        change: 'add-login',
        text: '',
        continueAnyway: { reason: 'small fix, reviewed in the PR' },
      },
    }),
  );
});

test('closing the gate notice sends nothing', async () => {
  renderChange(withPhase('in-review', { implement: NOT_APPROVED }));
  const bar = await screen.findByRole('group', { name: 'Change actions' });
  fireEvent.click(within(bar).getByRole('button', { name: 'Implement' }));
  const notice = await screen.findByRole('region', {
    name: 'Implement waits for an approved plan',
  });
  fireEvent.click(within(notice).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('region', { name: /waits for an approved plan/ })).toBeNull();
  expect(screen.queryByRole('form', { name: 'Implement' })).toBeNull();
  expect(posts).toEqual([]);
});

test('spec scenario: Implement on an Approved change opens the form with no notice', async () => {
  renderChange(withPhase('approved'));
  const bar = await screen.findByRole('group', { name: 'Change actions' });
  fireEvent.click(within(bar).getByRole('button', { name: 'Implement' }));
  expect(await screen.findByRole('form', { name: 'Implement' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: /waits for an approved plan/ })).toBeNull();
});
