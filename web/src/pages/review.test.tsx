// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData, type EventSourceLike } from '../api/live';
import type { Change, ReviewRound, ReviewsResponse, ScopeSummary } from '../api/types';
import { ChangeDocumentPage } from './document';

const change = {
  id: 'add-login',
  name: 'add-login',
  archived: false,
  archivedOn: null,
  path: 'openspec/changes/add-login',
  lastModified: '2026-12-01T00:00:00.000Z',
  schema: { name: 'spec-driven', from: 'default', source: 'builtin' },
  artifacts: [
    { id: 'proposal', generates: 'proposal.md', status: 'done', requires: [], missing: [] },
    { id: 'specs', generates: 'specs/**/*.md', status: 'done', requires: [], missing: [] },
    { id: 'design', generates: 'design.md', status: 'done', requires: [], missing: [] },
    { id: 'tasks', generates: 'tasks.md', status: 'done', requires: [], missing: [] },
  ],
  state: 'in-progress',
  progress: { completed: 0, total: 2, inProgress: 0 },
  tasks: [],
  sections: [],
  currentTask: null,
  deltas: [],
  files: ['design.md', 'notes.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'],
  warnings: [],
} satisfies Change;

const DOCUMENTS: Record<string, string> = {
  'specs/user-auth/spec.md': [
    '# Delta',
    '',
    '## ADDED Requirements',
    '',
    '### Requirement: Login',
    'Users SHALL sign in.',
    '',
    '#### Scenario: Ok',
    '- **WHEN** the user signs in',
    '- **THEN** it works',
  ].join('\n'),
  'tasks.md': [
    '## 1. Setup',
    '',
    '- [ ] 1.1 Create the store',
    '- [ ] 1.2 Add the API',
    '  with tests',
  ].join('\n'),
  'design.md': ['# Design', '', 'A paragraph', 'over two lines.'].join('\n'),
  'notes.md': '# Notes\n',
};

const summary = (
  state: ScopeSummary['state'],
  files: string[],
  extra: Partial<ScopeSummary> = {},
) => ({
  state,
  roundId: null,
  changedFiles: [],
  files,
  ...extra,
});

function reviewsWith(rounds: ReviewRound[] = [], change = summary('none', [])): ReviewsResponse {
  return {
    rounds,
    change: {
      ...change,
      files: ['design.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'],
    },
    artifacts: {
      proposal: summary('none', ['proposal.md']),
      specs: summary('none', ['specs/user-auth/spec.md']),
      design: summary('none', ['design.md']),
      tasks: summary('none', ['tasks.md']),
    },
    warnings: [],
  };
}

let reviews: ReviewsResponse;
let requested: string[];
let posts: { url: string; body: unknown; token: string | null }[];
let postAnswer: { status: number; body: unknown };

function renderDocument(path: string, archived = false) {
  const source: EventSourceLike = { onopen: null, onmessage: null, onerror: null, close() {} };
  const live = new LiveData({
    connect: () => source,
    fetchJson: async (url) => {
      requested.push(url);
      if (url.endsWith('/reviews')) return reviews;
      if (url.startsWith('/api/changes/') || url.startsWith('/api/history/')) return change;
      const file = new URLSearchParams(url.slice(url.indexOf('?'))).get('path')!;
      const relative = file.replace(/^openspec\/changes\/(archive\/)?add-login\//, '');
      return { path: file, content: DOCUMENTS[relative]!, modified: '2026-12-01T00:00:00.000Z' };
    },
  });
  live.start();
  return render(
    <LiveContext.Provider value={live}>
      <ChangeDocumentPage id="add-login" path={path} archived={archived} />
    </LiveContext.Provider>,
  );
}

beforeEach(() => {
  reviews = reviewsWith();
  requested = [];
  posts = [];
  postAnswer = { status: 200, body: reviewsWith() };
  const meta = document.createElement('meta');
  meta.name = 'stargaze-token';
  meta.content = 'page-token';
  document.head.append(meta);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const headers = new Headers(init?.headers);
    posts.push({
      url: String(input),
      body: JSON.parse(String(init?.body)),
      token: headers.get('x-stargaze-token'),
    });
    return new Response(JSON.stringify(postAnswer.body), { status: postAnswer.status });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.head.querySelector('meta[name="stargaze-token"]')?.remove();
});

async function comment(where: string, text: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Comment on ${where}` }));
  const form = screen.getByRole('form', { name: `Comment on ${where}` });
  fireEvent.input(within(form).getByRole('textbox', { name: 'Comment' }), {
    target: { value: text },
  });
  fireEvent.click(within(form).getByRole('button', { name: 'Add comment' }));
  await waitFor(() => expect(posts).toHaveLength(1));
  return form;
}

test('spec scenario: a comment on a requirement heading stores the file, its line and the quoted heading', async () => {
  renderDocument('specs/user-auth/spec.md');
  await comment('line 5', 'add a lockout scenario');
  expect(posts[0]).toEqual({
    url: '/api/changes/add-login/reviews/comment',
    token: 'page-token',
    body: {
      scope: { type: 'change' },
      comment: {
        file: 'specs/user-auth/spec.md',
        startLine: 5,
        endLine: 5,
        quote: 'Requirement: Login',
        text: 'add a lockout scenario',
      },
    },
  });
  // The form closes and the reviews are fetched again.
  await waitFor(() => expect(screen.queryByRole('form')).toBeNull());
  expect(requested.filter((url) => url.endsWith('/reviews'))).toHaveLength(2);
});

test('a comment on a list item records that item only, and a paragraph its whole range', async () => {
  renderDocument('tasks.md');
  await comment('lines 4–5', 'Split this task');
  expect(posts[0]!.body).toMatchObject({
    comment: { file: 'tasks.md', startLine: 4, endLine: 5, quote: '1.2 Add the API with tests' },
  });
  cleanup();
  posts = [];
  renderDocument('design.md');
  await comment('lines 3–4', 'Clearer');
  expect(posts[0]!.body).toMatchObject({
    comment: { file: 'design.md', startLine: 3, endLine: 4, quote: 'A paragraph over two lines.' },
  });
});

test('comments go to the chosen scope; the artifact is the one the document belongs to', async () => {
  renderDocument('design.md');
  fireEvent.click(await screen.findByRole('radio', { name: 'This artifact (design)' }));
  await comment('line 1', 'Rename');
  expect(posts[0]!.body).toMatchObject({ scope: { type: 'artifact', artifact: 'design' } });
});

test('a document outside every artifact can be commented on for the whole change only', async () => {
  renderDocument('notes.md');
  await screen.findByRole('button', { name: 'Comment on line 1' });
  expect(screen.queryByRole('radio')).toBeNull();
});

test('approving sends the scope and the message, then clears the message', async () => {
  renderDocument('design.md');
  const panel = await screen.findByRole('region', { name: 'Review' });
  fireEvent.click(within(panel).getByRole('radio', { name: 'This artifact (design)' }));
  const message = within(panel).getByRole('textbox', { name: 'Message' });
  fireEvent.input(message, { target: { value: '  Looks good  ' } });
  fireEvent.click(within(panel).getByRole('button', { name: 'Approve' }));
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toMatchObject({
    url: '/api/changes/add-login/reviews/decision',
    token: 'page-token',
    body: {
      scope: { type: 'artifact', artifact: 'design' },
      status: 'approved',
      message: 'Looks good',
    },
  });
  await waitFor(() => expect((message as HTMLTextAreaElement).value).toBe(''));
});

test('spec scenario: requesting changes with no message and no comments asks for one and sends nothing', async () => {
  renderDocument('design.md');
  const panel = await screen.findByRole('region', { name: 'Review' });
  fireEvent.click(within(panel).getByRole('button', { name: 'Request changes' }));
  expect((await within(panel).findByRole('alert')).textContent).toBe(
    'Add a message or a comment before requesting changes.',
  );
  expect(posts).toEqual([]);
});

test('pending comments are listed and let changes be requested without a message', async () => {
  reviews = reviewsWith([
    {
      id: 'r1',
      scope: { type: 'change' },
      status: 'pending',
      requestedBy: 'user',
      requestedAt: '2026-12-14T10:00:00.000Z',
      comments: [{ file: 'design.md', startLine: 1, endLine: 1, quote: 'Design', text: 'Rename' }],
      files: [],
    },
  ]);
  renderDocument('design.md');
  const list = await screen.findByRole('list', { name: 'Pending comments' });
  expect(list.textContent).toBe('design.md:1 — “Design” — Rename');
  fireEvent.click(screen.getByRole('button', { name: 'Request changes' }));
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]!.body).toEqual({ scope: { type: 'change' }, status: 'changes-requested' });
});

test('the scope state is shown, with the changed files of a stale approval', async () => {
  reviews = reviewsWith([], summary('stale', [], { changedFiles: ['design.md'] }));
  renderDocument('design.md');
  const panel = await screen.findByRole('region', { name: 'Review' });
  expect(
    within(panel).getByText('Changed since approval', { selector: '[data-review]' }),
  ).toBeTruthy();
  expect(
    within(panel).getByText(
      (_, element) =>
        element?.tagName === 'P' && element.textContent === 'Changed since approval: design.md',
    ),
  ).toBeTruthy();
});

test('a refused request shows the server message', async () => {
  postAnswer = { status: 400, body: { error: 'Change "add-login" has no artifact "x"' } };
  renderDocument('design.md');
  const panel = await screen.findByRole('region', { name: 'Review' });
  fireEvent.click(within(panel).getByRole('button', { name: 'Approve' }));
  expect((await within(panel).findByRole('alert')).textContent).toBe(
    'Change "add-login" has no artifact "x"',
  );
});

test('archived change documents have no review panel and no comment buttons', async () => {
  renderDocument('design.md', true);
  await screen.findByRole('heading', { name: 'Design' });
  expect(screen.queryByRole('region', { name: 'Review' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Comment on/ })).toBeNull();
  expect(requested.some((url) => url.endsWith('/reviews'))).toBe(false);
});

describe('changes since the last review', () => {
  const decided = (status: ReviewRound['status'], content: string): ReviewRound => ({
    id: `r-${status}`,
    scope: { type: 'change' },
    status,
    requestedBy: 'agent',
    requestedAt: '2026-12-13T09:00:00.000Z',
    decidedAt: '2026-12-13T10:00:00.000Z',
    message: 'Use SQLite instead of JSON files',
    comments: [],
    files: [{ path: 'design.md', sha256: 'x', content }],
  });

  test('spec scenario: after a revision, the added and removed lines since the decision are shown', async () => {
    // The fixture's design.md as it is now, against the version reviewed before the agent revised it.
    const reviewed = ['# Design', '', 'Store reviews in JSON files', 'over two lines.'].join('\n');
    reviews = reviewsWith([decided('changes-requested', reviewed)]);
    renderDocument('design.md');
    const toggle = await screen.findByRole('button', { name: 'Changes since review' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    const view = screen.getByRole('region', { name: 'Changes since last review' });
    expect(
      within(view).getByText(/1 line added, 1 removed since the last review/).textContent,
    ).toBe('1 line added, 1 removed since the last review (changes requested on 2026-12-13).');
    const rows = [...view.querySelectorAll('[data-diff]')].map(
      (row) => `${row.getAttribute('data-diff')}: ${row.lastChild!.textContent}`,
    );
    expect(rows).toEqual([
      'same: # Design',
      'same:  ',
      'removed: Store reviews in JSON files',
      'added: A paragraph',
      'same: over two lines.',
    ]);
    expect(within(view).getByText('Removed:')).toBeTruthy();
    // The rendered document and its comment buttons are replaced by the comparison.
    expect(screen.queryByRole('button', { name: /^Comment on/ })).toBeNull();
    fireEvent.click(toggle);
    expect(await screen.findByRole('button', { name: 'Comment on line 1' })).toBeTruthy();
  });

  test('an unchanged document says so; the newest decision that covered the file is the baseline', async () => {
    reviews = reviewsWith([
      decided('changes-requested', 'old'),
      {
        ...decided('approved', DOCUMENTS['design.md']!),
        id: 'r2',
        decidedAt: '2026-12-14T08:00:00.000Z',
      },
      { ...decided('pending', 'ignored'), id: 'r3', decidedAt: undefined },
    ]);
    renderDocument('design.md');
    fireEvent.click(await screen.findByRole('button', { name: 'Changes since review' }));
    expect(
      screen.getByText('No changes since the last review (approved on 2026-12-14).'),
    ).toBeTruthy();
  });

  test('a document never covered by a decision offers no comparison', async () => {
    reviews = reviewsWith([decided('approved', 'other')]);
    renderDocument('tasks.md');
    await screen.findByRole('button', { name: 'Comment on line 1' });
    expect(screen.queryByRole('button', { name: 'Changes since review' })).toBeNull();
  });
});
