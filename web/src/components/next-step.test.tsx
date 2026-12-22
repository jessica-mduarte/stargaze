// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { Router } from 'wouter-preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type {
  ArtifactStatus,
  GateResult,
  GateSettingsResponse,
  Phase,
  Progress,
  ReviewState,
} from '../api/types';
import { nextStep, NextStepLine, SPLIT_TEXT, SplitHint } from './next-step';

const artifact = (id: string, status: ArtifactStatus['status']): ArtifactStatus => ({
  id,
  generates: `${id}.md`,
  status,
  requires: [],
  missing: [],
});
const planned = ['proposal', 'design', 'tasks'].map((id) => artifact(id, 'done'));
const progress = (completed: number, total: number): Progress => ({
  completed,
  total,
  inProgress: 0,
});
const OPEN: GateResult = { open: true, missing: [] };
const NOT_APPROVED: GateResult = { open: false, missing: ['The plan is not approved yet'] };

interface Fields {
  phase?: Phase;
  review?: ReviewState;
  artifacts?: ArtifactStatus[];
  progress?: Progress;
  implement?: GateResult;
}
const change = (fields: Fields = {}) => ({
  id: 'add-login',
  artifacts: fields.artifacts ?? planned,
  progress: fields.progress ?? progress(0, 4),
  phase: fields.phase ?? 'in-review',
  review: fields.review ?? 'none',
  gates: { implement: fields.implement ?? NOT_APPROVED, archive: NOT_APPROVED },
});
const label = (fields: Fields) => nextStep(change(fields)).label;

test('spec table: each phase has its next step', () => {
  expect(
    label({
      phase: 'planning',
      artifacts: [
        artifact('proposal', 'done'),
        artifact('design', 'ready'),
        artifact('tasks', 'blocked'),
      ],
    }),
  ).toBe('Finish the plan: design, tasks still to write');
  expect(label({ phase: 'planning', review: 'changes-requested' })).toBe(
    'Revise the plan with the review comments',
  );
  expect(label({ phase: 'in-review' })).toBe('Review the plan before implementing');
  expect(label({ phase: 'approved', review: 'approved' })).toBe('Implement the plan');
  expect(label({ phase: 'applying', progress: progress(1, 4) })).toBe(
    'Implement the remaining tasks',
  );
  // Changes requested after work started: the phase is Applying, so implementing continues.
  expect(label({ phase: 'applying', review: 'changes-requested' })).toBe(
    'Implement the remaining tasks',
  );
  expect(label({ phase: 'ready-to-archive', progress: progress(4, 4) })).toBe(
    'Verify, then archive',
  );
  // An unknown schema has no artifacts: the tasks are what is missing.
  expect(label({ phase: 'planning', artifacts: [], progress: progress(0, 0) })).toBe(
    'Finish the plan: tasks still to write',
  );
});

test('spec scenario: changes requested offers to revise with the review comments', () => {
  expect(nextStep(change({ phase: 'planning', review: 'changes-requested' }))).toEqual({
    label: 'Revise the plan with the review comments',
    actions: [
      {
        type: 'request',
        label: 'Ask the agent to revise',
        kind: 'revise',
        text: 'Revise the plan to address the comments of the latest review.',
      },
    ],
  });
});

test('spec scenario: a plan waiting for review links to its first document', () => {
  expect(nextStep(change({ phase: 'in-review' })).actions).toEqual([
    { type: 'link', label: 'Open the plan', href: '/changes/add-login/docs/proposal.md' },
  ]);
});

let posts: unknown[];
let answer: { status: number; body: unknown };
let settings: GateSettingsResponse;
beforeEach(() => {
  posts = [];
  answer = { status: 201, body: { id: 7, state: 'sent' } };
  settings = { implement: true, archive: true };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    posts.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function withLive(children: ComponentChildren) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) => {
      if (path === '/api/gates') return settings;
      throw new Error(`unexpected ${path}`);
    },
  });
  return (
    <LiveContext.Provider value={live}>
      <Router>{children}</Router>
    </LiveContext.Provider>
  );
}

const renderLine = (fields: Fields, onArchive?: () => void) =>
  render(withLive(<NextStepLine change={change(fields)} onArchive={onArchive} />));

test('implement on an approved change sends its request at once', async () => {
  renderLine({ phase: 'approved', review: 'approved', implement: OPEN });
  fireEvent.click(screen.getByRole('button', { name: 'Implement' }));
  await waitFor(() =>
    expect(posts).toEqual([{ kind: 'implement', change: 'add-login', text: '' }]),
  );
  expect((await screen.findByRole('status')).textContent).toBe('Sent as request #7.');
});

test('implement with a closed gate shows the notice; Continue anyway sends with the reason', async () => {
  renderLine({ phase: 'applying', progress: progress(1, 4) });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Implement' })).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: 'Implement' }));
  const notice = await screen.findByRole('region', {
    name: 'Implement waits for an approved plan',
  });
  expect(notice.textContent).toContain('The plan is not approved yet');
  expect(screen.getByRole('link', { name: 'Open the plan' }).getAttribute('href')).toBe(
    '/changes/add-login/docs/proposal.md',
  );
  expect(posts).toEqual([]);
  fireEvent.input(screen.getByLabelText('Reason (optional)'), { target: { value: 'hotfix' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue anyway' }));
  await waitFor(() =>
    expect(posts).toEqual([
      {
        kind: 'implement',
        change: 'add-login',
        text: '',
        continueAnyway: { reason: 'hotfix' },
      },
    ]),
  );
  expect(screen.queryByRole('region', { name: 'Implement waits for an approved plan' })).toBeNull();
});

test('spec scenario: a dependency refusal names what is missing and has no override', async () => {
  answer = {
    status: 409,
    body: {
      error: 'x',
      gate: 'dependencies',
      missing: ['add-export is not archived yet', 'No change is named typo'],
    },
  };
  renderLine({ phase: 'approved', review: 'approved', implement: OPEN });
  fireEvent.click(screen.getByRole('button', { name: 'Implement' }));
  const notice = await screen.findByRole('region', {
    name: 'Implement waits for what it depends on',
  });
  expect(notice.textContent).toContain('add-export is not archived yet');
  expect(notice.textContent).toContain('No change is named typo');
  expect(screen.queryByRole('button', { name: 'Continue anyway' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Open the work order' }).getAttribute('href')).toBe(
    '/project',
  );
});

test('a planning step on a change that waits for others shows the warning', async () => {
  answer.body = { id: 7, state: 'sent', warnings: ['add-export is not archived yet'] };
  renderLine({ phase: 'planning', review: 'changes-requested' });
  fireEvent.click(screen.getByRole('button', { name: 'Ask the agent to revise' }));
  expect((await screen.findByRole('status')).textContent).toBe(
    'Sent as request #7. Before Implement: add-export is not archived yet.',
  );
});

test('a disabled implement gate sends without a notice', async () => {
  settings = { implement: false, archive: true };
  renderLine({ phase: 'applying', progress: progress(1, 4) });
  // Let the settings load before clicking.
  await new Promise((resolve) => setTimeout(resolve, 0));
  fireEvent.click(screen.getByRole('button', { name: 'Implement' }));
  await waitFor(() =>
    expect(posts).toEqual([{ kind: 'implement', change: 'add-login', text: '' }]),
  );
});

test('archive opens the dialog on the change page, and links to the change from the home row', () => {
  const onArchive = vi.fn();
  renderLine({ phase: 'ready-to-archive', progress: progress(4, 4) }, onArchive);
  fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
  expect(onArchive).toHaveBeenCalledOnce();
  cleanup();
  renderLine({ phase: 'ready-to-archive', progress: progress(4, 4) });
  expect(screen.getByRole('link', { name: 'Archive' }).getAttribute('href')).toBe(
    '/changes/add-login',
  );
});
const impact = (added: number) => ({ specs: 2, added, modified: 0, removed: 0, renamed: 0 });

test('spec scenario: a large change shows the split hint, which sends an explore request', async () => {
  render(
    <SplitHint change={{ id: 'add-billing', impact: impact(12), progress: progress(0, 8) }} />,
  );
  const hint = screen.getByRole('complementary', { name: 'Split hint' });
  expect(hint.textContent).toContain('Focused changes are easier to review and archive.');
  fireEvent.click(screen.getByRole('button', { name: 'Ask how to split it' }));
  await waitFor(() =>
    expect(posts).toEqual([{ kind: 'explore', change: 'add-billing', text: SPLIT_TEXT }]),
  );
  expect((await screen.findByRole('status')).textContent).toBe('Sent as request #7.');
});

test('more than 25 tasks also shows the hint; a small change with 25 tasks does not', () => {
  render(<SplitHint change={{ id: 'a', impact: impact(2), progress: progress(0, 26) }} />);
  expect(screen.getByRole('complementary', { name: 'Split hint' })).toBeTruthy();
  cleanup();
  const { container } = render(
    <SplitHint change={{ id: 'a', impact: impact(9), progress: progress(0, 25) }} />,
  );
  expect(container.textContent).toBe('');
});
