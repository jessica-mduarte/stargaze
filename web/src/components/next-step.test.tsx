// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { Router } from 'wouter-preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ArtifactStatus, Progress, ReviewState } from '../api/types';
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
const change = (fields: { artifacts?: ArtifactStatus[]; progress?: Progress } = {}) => ({
  id: 'add-login',
  artifacts: planned,
  progress: progress(0, 4),
  ...fields,
});
const label = (review: ReviewState, fields?: Parameters<typeof change>[0]) =>
  nextStep(change(fields), review).label;

test('each situation has its next step', () => {
  expect(
    label('none', {
      artifacts: [
        artifact('proposal', 'done'),
        artifact('design', 'ready'),
        artifact('tasks', 'blocked'),
      ],
    }),
  ).toBe('Finish the plan: design, tasks still to write');
  expect(
    label('none', { artifacts: [artifact('proposal', 'done'), artifact('specs', 'skipped')] }),
  ).toBe('Review the plan before implementing');
  expect(label('pending')).toBe('Review the plan before implementing');
  expect(label('approved')).toBe('Implement the remaining tasks');
  expect(label('none', { progress: progress(1, 4) })).toBe('Implement the remaining tasks');
  expect(label('approved', { progress: progress(4, 4) })).toBe('Verify, then archive');
  expect(label('none', { progress: progress(0, 0) })).toBe('Review the plan before implementing');
});

test('spec scenario: changes requested comes before anything else', () => {
  const step = nextStep(change({ progress: progress(2, 4) }), 'changes-requested');
  expect(step).toEqual({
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
  expect(nextStep(change(), 'none').actions).toEqual([
    { type: 'link', label: 'Open the plan', href: '/changes/add-login/docs/proposal.md' },
  ]);
});

let posts: unknown[];
beforeEach(() => {
  posts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    posts.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ id: 7, state: 'sent' }), { status: 201 });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderLine = (
  review: ReviewState,
  fields?: Parameters<typeof change>[0],
  onArchive?: () => void,
) =>
  render(
    <Router>
      <NextStepLine change={change(fields)} review={review} onArchive={onArchive} />
    </Router>,
  );

test('a request step sends its request for the change', async () => {
  renderLine('approved');
  fireEvent.click(screen.getByRole('button', { name: 'Implement' }));
  await waitFor(() =>
    expect(posts).toEqual([{ kind: 'implement', change: 'add-login', text: '' }]),
  );
  expect((await screen.findByRole('status')).textContent).toBe('Sent as request #7.');
});

test('archive opens the dialog on the change page, and links to the change from the home row', () => {
  const onArchive = vi.fn();
  renderLine('approved', { progress: progress(4, 4) }, onArchive);
  fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
  expect(onArchive).toHaveBeenCalledOnce();
  cleanup();
  renderLine('approved', { progress: progress(4, 4) });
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
