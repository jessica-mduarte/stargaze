// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Router } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';
import { LiveContext } from '../api/hooks';
import { LiveData, type EventSourceLike } from '../api/live';
import type {
  ActiveChangeResponse,
  AgentRequest,
  AgentStatus,
  Change,
  GateResult,
  ReviewState,
} from '../api/types';
import { ChangePage } from '../pages/change';
import { HomePage } from '../pages/home';
import {
  ArchiveDialog,
  STEERING_QUESTION_KEY,
  SteeringQuestion,
  steeringRequest,
} from './archive-dialog';
import { AgentChoiceProvider } from './agent-choice';
import { AgentStatusLine, CONNECT_LINE, RequestForm, RequestList } from './requests';

const change: ActiveChangeResponse = {
  phase: 'applying',
  gates: { implement: { open: true, missing: [] }, archive: { open: true, missing: [] } },
  gateSkipped: false,
  review: 'none',
  reviewRequest: null,
  groups: [],
  impact: { specs: 0, added: 0, modified: 0, removed: 0, renamed: 0 },
  id: 'add-login',
  name: 'add-login',
  archived: false,
  archivedOn: null,
  path: 'openspec/changes/add-login',
  lastModified: '2026-12-01T00:00:00.000Z',
  schema: { name: 'spec-driven', from: 'default', source: 'builtin' },
  artifacts: [],
  state: 'in-progress',
  progress: { completed: 8, total: 10, inProgress: 0 },
  tasks: [],
  sections: [
    {
      file: 'tasks.md',
      heading: '1. Setup',
      completed: 2,
      total: 2,
      inProgress: false,
      complete: true,
    },
    {
      file: 'tasks.md',
      heading: '2. Server',
      completed: 6,
      total: 8,
      inProgress: false,
      complete: false,
    },
  ],
  currentTask: null,
  deltas: [
    {
      id: 'user-auth',
      path: 'specs/user-auth/spec.md',
      added: [{ name: 'Passkeys', scenarios: 1 }],
      modified: [{ name: 'Login', scenarios: 2 }],
      removed: [],
      renamed: [],
    },
  ] as unknown as Change['deltas'],
  files: [],
  warnings: [],
};

const finished: ActiveChangeResponse = {
  ...change,
  progress: { completed: 10, total: 10, inProgress: 0 },
};

function request(fields: Partial<AgentRequest>): AgentRequest {
  return {
    id: 1,
    kind: 'revise',
    change: 'add-login',
    text: 'Use SQLite',
    options: {},
    state: 'queued',
    order: fields.id ?? 1,
    scope: [],
    createdAt: '2026-12-17T10:00:00.000Z',
    ...fields,
  };
}

let gets: Record<string, unknown>;
let posts: { url: string; body: unknown }[];
let answers: Record<string, { status: number; body: unknown }>;

function renderWith(children: ComponentChildren) {
  const live = new LiveData({
    connect: () =>
      ({ onopen: null, onmessage: null, onerror: null, close() {} }) as unknown as EventSourceLike,
    fetchJson: async (path) => {
      const key = Object.keys(gets).find(
        (prefix) => path === prefix || path.startsWith(`${prefix}?`),
      );
      if (!key) throw new Error(`unexpected GET ${path}`);
      return gets[key];
    },
  });
  live.start();
  return render(
    <LiveContext.Provider value={live}>
      <Router hook={useHashLocation}>{children}</Router>
    </LiveContext.Provider>,
  );
}

beforeEach(() => {
  window.location.hash = '';
  sessionStorage.clear();
  gets = {
    '/api/agent': { connected: false, connectedAt: null, waiting: false } satisfies AgentStatus,
    '/api/requests': { requests: [] },
    '/api/cli': { available: true },
    '/api/gates': { implement: true, archive: true },
    '/api/models/defaults': {},
  };
  posts = [];
  answers = {};
  const meta = document.createElement('meta');
  meta.name = 'stargaze-token';
  meta.content = 'page-token';
  document.head.append(meta);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    posts.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    const answer = answers[url] ?? { status: 201, body: request({ id: 7, state: 'sent' }) };
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.head.querySelector('meta[name="stargaze-token"]')?.remove();
});

// 5.1 The request list

test('each state is shown; queued requests can be sent now or cancelled, taken ones cancelled', async () => {
  renderWith(
    <RequestList
      requests={[
        request({ id: 1, state: 'queued' }),
        request({ id: 2, state: 'sent', sentAt: '2026-12-17T10:01:00.000Z' }),
        request({ id: 3, state: 'taken' }),
        request({ id: 4, state: 'done', finishedAt: '2026-12-17T10:02:00.000Z' }),
        request({ id: 5, state: 'cancelled', finishedAt: '2026-12-17T10:02:00.000Z' }),
      ]}
    />,
  );
  const item = (id: number) => document.querySelector<HTMLElement>(`[data-request="${id}"]`)!;
  expect(within(item(1)).getByText('Queued')).toBeTruthy();
  expect(within(item(2)).getByText('Sent to agent')).toBeTruthy();
  expect(within(item(3)).getByText('Agent working')).toBeTruthy();
  expect(within(item(4)).getByText('Done')).toBeTruthy();
  expect(within(item(5)).getByText('Cancelled')).toBeTruthy();
  expect(within(item(1)).getByText('Use SQLite')).toBeTruthy();
  for (const id of [2, 4, 5]) expect(within(item(id)).queryByRole('button')).toBeNull();
  // A taken request can be given up on, and the row says what that does not do.
  expect(
    within(item(3))
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Cancel']);
  expect(within(item(3)).getByText('Cancel does not stop the agent.')).toBeTruthy();
  expect(within(item(1)).queryByText('Cancel does not stop the agent.')).toBeNull();

  fireEvent.click(within(item(1)).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(posts.map((post) => post.url)).toEqual(['/api/requests/1/cancel']));
  const sendNow = within(item(1)).getByRole('button', { name: 'Send now' }) as HTMLButtonElement;
  await waitFor(() => expect(sendNow.disabled).toBe(false));
  fireEvent.click(sendNow);
  await waitFor(() => expect(posts.at(-1)?.url).toBe('/api/requests/1/resend'));
});

test('a waiting request says why, and is not offered "Send now" while the agent is busy', () => {
  renderWith(
    <RequestList
      requests={[
        request({ id: 6, waiting: { reason: 'no-lane', requests: [5] } }),
        request({ id: 7, waiting: { reason: 'no-lane', requests: [] } }),
        request({ id: 8, waiting: { reason: 'no-agent' } }),
        request({ id: 9 }),
      ]}
    />,
  );
  const item = (id: number) =>
    within(document.querySelector<HTMLElement>(`[data-request="${id}"]`)!);
  const reason = item(6).getByText('Waits for request #5');
  expect(reason.title).toMatch(/^asked /);
  expect(item(7).getByText('Waits for the agent to be free')).toBeTruthy();
  expect(item(8).getByText('No agent connected')).toBeTruthy();
  expect(item(9).getByText(/^asked /)).toBeTruthy();
  const buttons = (id: number) =>
    item(id)
      .getAllByRole('button')
      .map((button) => button.textContent);
  expect([6, 7, 8, 9].map(buttons)).toEqual([
    ['Cancel'],
    ['Cancel'],
    ['Send now', 'Cancel'],
    ['Send now', 'Cancel'],
  ]);
});

test.each<[string, AgentRequest['waiting'], string]>([
  [
    'every lane busy',
    { reason: 'no-lane', requests: [4, 5] },
    'No lane is free: waits for request #4 and request #5',
  ],
  ['every lane busy with typed text', { reason: 'no-lane', requests: [] }, 'No lane is free'],
  [
    'code change running',
    { reason: 'code-running', request: 5 },
    'Waits for request #5, which changes the project code',
  ],
  [
    'same change',
    { reason: 'scope-conflict', request: 5, change: 'add-login' },
    'Waits for request #5: both need the add-login change folder',
  ],
  [
    'the whole project',
    { reason: 'scope-conflict', request: 5, change: null },
    'Waits for request #5: one of them needs the whole project',
  ],
])('add-agent-lanes: with two lanes, %s', async (_name, waiting, text) => {
  gets['/api/lanes'] = { defined: true, lanes: [{ id: 'lane-1' }, { id: 'lane-2' }] };
  gets['/api/session/lane-1'] = gets['/api/session/lane-2'] = { state: 'busy', entries: [] };
  renderWith(<RequestList requests={[request({ id: 6, waiting })]} />);
  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
});

test('open requests come first, then the newest finished ones up to the limit', () => {
  renderWith(
    <RequestList
      limitFinished={1}
      requests={[
        request({ id: 1, state: 'sent' }),
        request({ id: 2, state: 'queued' }),
        request({ id: 3, state: 'sent' }),
      ]}
    />,
  );
  const ids = [...document.querySelectorAll('[data-request]')].map((item) =>
    item.getAttribute('data-request'),
  );
  expect(ids).toEqual(['2', '3']);
});

// add-work-order: moving queued requests

const shownIds = () =>
  [...document.querySelectorAll('[data-request]')].map((item) => item.getAttribute('data-request'));

test('spec scenario: the queue shows in the order it will run, and can be moved', async () => {
  renderWith(
    <RequestList
      movable
      requests={[
        request({ id: 1, state: 'done' }),
        request({ id: 2, state: 'taken' }),
        request({ id: 3 }),
        request({ id: 4, order: 2.5 }),
        request({ id: 5 }),
      ]}
    />,
  );
  expect(shownIds()).toEqual(['2', '4', '3', '5', '1']);
  const button = (label: string, id: number) =>
    screen.getByRole<HTMLButtonElement>('button', { name: `${label}: request #${id}` });
  expect(button('Move up', 4).disabled).toBe(true);
  expect(button('Move to the top', 4).disabled).toBe(true);
  expect(button('Move down', 5).disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Move up: request #2' })).toBeNull();
  fireEvent.click(button('Move to the top', 5));
  await waitFor(() =>
    expect(posts).toEqual([{ url: '/api/requests/5/move', body: { to: 'top' } }]),
  );
});

test('spec scenario: a request that started in between says so', async () => {
  answers['/api/requests/2/move'] = {
    status: 409,
    body: { error: 'Request #2 has already started or finished.' },
  };
  renderWith(<RequestList movable requests={[request({ id: 1 }), request({ id: 2 })]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Move up: request #2' }));
  expect((await screen.findByRole('alert')).textContent).toContain('already started');
});

test('a list of one change, or a queue of one, has no move buttons', () => {
  const two = [request({ id: 1 }), request({ id: 2 })];
  renderWith(<RequestList requests={two} />);
  expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull();
  cleanup();
  renderWith(<RequestList movable requests={two.slice(1)} />);
  expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull();
});

test('spec scenario: a planning request shows what its change waits for', async () => {
  answers['/api/requests'] = {
    status: 201,
    body: { ...request({ id: 7 }), warnings: ['add-export is not archived yet'] },
  };
  renderWith(<RequestForm kind="revise" change="add-login" />);
  fireEvent.input(screen.getByLabelText('Your request'), { target: { value: 'x' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send to agent' }));
  expect((await screen.findByRole('status')).textContent).toBe(
    'Request #7 queued. Before Implement: add-export is not archived yet.',
  );
});

// 5.2 The agent connection line

test('no agent connected: the connect line with a copy button', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  renderWith(<AgentStatusLine />);
  expect(await screen.findByText(/No agent connected/)).toBeTruthy();
  expect(screen.getByText(CONNECT_LINE)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(CONNECT_LINE));
  expect(await screen.findByText('Copied')).toBeTruthy();
});

test('a connected agent is shown with no instructions', async () => {
  gets['/api/agent'] = { connected: true, connectedAt: '2026-12-17T10:00:00.000Z', waiting: false };
  renderWith(<AgentStatusLine />);
  expect(await screen.findByText(/terminal session for .* is connected since/)).toBeTruthy();
  expect(screen.queryByText(CONNECT_LINE)).toBeNull();
});

// 5.3 Home: new change and ask

test('spec scenario: propose from the home page', async () => {
  gets['/api/project'] = {
    name: 'sample',
    store: null,
    summary: {
      activeByState: { planning: 0, ready: 0, 'in-progress': 0, complete: 0 },
      tasks: { completed: 0, total: 0 },
      specs: 0,
      requirements: 0,
      archived: 0,
    },
    changes: [],
    warnings: [],
  };
  gets['/api/groups'] = { exists: false, groups: [], warnings: [] };
  renderWith(<HomePage />);
  fireEvent.click(await screen.findByRole('button', { name: 'New change' }));
  const form = screen.getByRole('form', { name: 'New change' });
  fireEvent.input(within(form).getByRole('textbox', { name: 'Problem' }), {
    target: { value: 'Users cannot get their reports out of the app' },
  });
  fireEvent.input(within(form).getByRole('textbox', { name: 'Scope' }), {
    target: { value: 'Export a report as CSV from the report page' },
  });
  fireEvent.click(within(form).getByRole('button', { name: 'Send to agent' }));
  await waitFor(() =>
    expect(posts).toEqual([
      {
        url: '/api/requests',
        body: {
          kind: 'propose',
          change: null,
          text:
            '## Problem\nUsers cannot get their reports out of the app\n\n' +
            '## Scope\nExport a report as CSV from the report page',
        },
      },
    ]),
  );
  expect(await screen.findByText('Request #7 sent to the agent.')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();

  // Opening a form again clears the confirmation; a change with no agent connected is queued.
  answers['/api/requests'] = { status: 201, body: request({ id: 8, state: 'queued' }) };
  fireEvent.click(screen.getByRole('button', { name: 'New change' }));
  expect(screen.queryByText('Request #7 sent to the agent.')).toBeNull();
  for (const name of ['Problem', 'Scope'])
    fireEvent.input(screen.getByRole('textbox', { name }), { target: { value: 'x' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send to agent' }));
  expect(await screen.findByText('Request #8 queued.')).toBeTruthy();

  // Ask still opens under the title.
  fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Your request' })).toBeTruthy();
});

test('spec scenario: an empty request asks for the text and sends nothing', async () => {
  renderWith(<RequestForm kind="explore" />);
  fireEvent.click(screen.getByRole('button', { name: 'Send to agent' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Write what you want the agent to do.',
  );
  expect(posts).toEqual([]);
});

// 5.4 The change page request bar

function renderChangePage(data: Change | ActiveChangeResponse, archived = false) {
  const base = archived ? '/api/history/add-login' : '/api/changes/add-login';
  gets[base] = { ...change, ...data, archived };
  gets[`${base}/reviews`] = {
    rounds: [],
    change: { state: 'none', roundId: null, changedFiles: [], files: [] },
    artifacts: {},
  };
  return renderWith(<ChangePage id="add-login" archived={archived} />);
}

test('spec scenario: implement up to a section', async () => {
  renderChangePage(change);
  const bar = await screen.findByRole('group', { name: 'Change actions' });
  fireEvent.click(within(bar).getByRole('button', { name: 'Implement' }));
  const form = screen.getByRole('form', { name: 'Implement' });
  fireEvent.change(within(form).getByRole('combobox'), { target: { value: '2. Server' } });
  fireEvent.click(within(form).getByRole('button', { name: 'Send to agent' }));
  await waitFor(() =>
    expect(posts[0]?.body).toEqual({
      kind: 'implement',
      change: 'add-login',
      text: '',
      section: '2. Server',
    }),
  );
});

const refusal = (replaceable: boolean) => ({
  status: 409,
  body: {
    error: `Request #6 to implement add-login is already ${replaceable ? 'queued' : 'with the agent'}.`,
    existing: 6,
    replaceable,
  },
});
const REPLACE = 'Cancel the queued request and send this one';

test('spec scenario: a queued implement request is named and can be replaced from the form', async () => {
  answers['/api/requests'] = refusal(true);
  renderChangePage(change);
  const bar = await screen.findByRole('group', { name: 'Change actions' });
  fireEvent.click(within(bar).getByRole('button', { name: 'Implement' }));
  const form = screen.getByRole('form', { name: 'Implement' });
  fireEvent.change(within(form).getByRole('combobox'), { target: { value: '2. Server' } });
  fireEvent.click(within(form).getByRole('button', { name: 'Send to agent' }));
  const notice = await within(form).findByRole('region', {
    name: 'Request #6 to implement add-login is already queued.',
  });
  expect(within(form).queryByRole('alert')).toBeNull();

  delete answers['/api/requests'];
  fireEvent.click(within(notice).getByRole('button', { name: REPLACE }));
  expect(await within(form).findByText('Request #7 sent to the agent.')).toBeTruthy();
  expect(posts.at(-1)?.body).toEqual({
    kind: 'implement',
    change: 'add-login',
    text: '',
    section: '2. Server',
    replace: 6,
  });
  expect(screen.queryByRole('button', { name: REPLACE })).toBeNull();
});

test('spec scenario: it started in between: the refusal comes back without the offer', async () => {
  answers['/api/requests'] = refusal(true);
  renderChangePage(change);
  const next = await screen.findByLabelText('Next step for add-login');
  fireEvent.click(within(next).getByRole('button', { name: /Implement|Continue/ }));
  const replace = await screen.findByRole('button', { name: REPLACE });
  answers['/api/requests'] = refusal(false);
  fireEvent.click(replace);
  const notice = await screen.findByRole('region', {
    name: 'Request #6 to implement add-login is already with the agent.',
  });
  expect(posts.map((post) => (post.body as { replace?: number }).replace)).toEqual([undefined, 6]);
  expect(screen.queryByRole('button', { name: REPLACE })).toBeNull();
  fireEvent.click(within(notice).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('region', { name: /Request #6/ })).toBeNull();
});

test('an archived change shows no actions', async () => {
  renderChangePage({ ...change, archived: true }, true);
  expect(await screen.findByRole('heading', { name: 'add-login' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Actions' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
});

// 5.5 The archive dialog (cli-actions scenarios)

/** The archive gate as the server computes it (src/core/gates.ts). */
function archiveGateOf(data: Change, review: ReviewState): GateResult {
  const open = data.progress.total - data.progress.completed;
  const missing = [
    ...(open > 0 ? [`${open} ${open === 1 ? 'task is' : 'tasks are'} not done`] : []),
    ...(review === 'approved' ? [] : ['The plan is not approved yet']),
  ];
  return { open: missing.length === 0, missing };
}

function renderDialog(data: Change, review: ReviewState = 'approved') {
  const onClose = vi.fn();
  renderWith(
    <ArchiveDialog
      change={data}
      review={review}
      gate={archiveGateOf(data, review)}
      onClose={onClose}
    />,
  );
  return { onClose, archive: () => screen.getByRole('button', { name: 'Archive' }) };
}

test('spec scenario: archive a finished change and open its archived page', async () => {
  answers['/api/changes/add-login/archive'] = {
    status: 200,
    body: { ok: true, archivedAs: '2026-12-17-add-login', warnings: [], output: '' },
  };
  const { archive } = renderDialog(finished);
  expect(screen.getByRole('list', { name: 'Spec updates' }).textContent).toBe(
    'user-auth: 1 added, 1 changed',
  );
  expect(screen.getByText('10 of 10 done')).toBeTruthy();
  await waitFor(() => expect((archive() as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(archive());
  await waitFor(() => expect(window.location.hash).toBe('#/history/2026-12-17-add-login'));
  expect(posts.map((post) => post.url)).toEqual(['/api/changes/add-login/archive']);
  expect(screen.queryByRole('button', { name: 'Ask the agent to archive' })).toBeNull();
  expect(JSON.parse(sessionStorage.getItem(STEERING_QUESTION_KEY)!)).toEqual({
    change: 'add-login',
    archivedAs: '2026-12-17-add-login',
  });
});

// add-practice-guidance 4.3: the steering question after an archive

function askAbout(archivedAs: string) {
  sessionStorage.setItem(
    STEERING_QUESTION_KEY,
    JSON.stringify({ change: 'add-login', archivedAs: '2026-12-17-add-login' }),
  );
  return renderWith(<SteeringQuestion archivedAs={archivedAs} />);
}

test('spec scenario: decision kept: Yes asks the agent to add it to the steering', async () => {
  askAbout('2026-12-17-add-login');
  fireEvent.click(await screen.findByRole('button', { name: 'Yes' }));
  await waitFor(() =>
    expect(posts).toEqual([
      { url: '/api/requests', body: steeringRequest('add-login', '2026-12-17-add-login') },
    ]),
  );
  expect(steeringRequest('add-login', '2026-12-17-add-login')).toEqual({
    kind: 'other',
    change: null,
    text:
      'Update openspec/config.yaml with the decisions of the archived change add-login ' +
      '(openspec/changes/archive/2026-12-17-add-login) that future changes must follow: add ' +
      "constraints to `context` or `rules`, keep it short, and do not copy the change's content.",
  });
  expect((await screen.findByRole('status')).textContent).toBe('Sent to the agent as request #7.');
  expect(sessionStorage.getItem(STEERING_QUESTION_KEY)).toBeNull();
});

test('spec scenario: no decision: No sends nothing and the question goes away', async () => {
  askAbout('2026-12-17-add-login');
  fireEvent.click(await screen.findByRole('button', { name: 'No' }));
  expect(screen.queryByRole('region', { name: 'Steering question' })).toBeNull();
  expect(posts).toEqual([]);
  expect(sessionStorage.getItem(STEERING_QUESTION_KEY)).toBeNull();
});

test('the question is asked only on the page of the change just archived', () => {
  askAbout('2026-11-02-add-signup');
  expect(screen.queryByRole('region', { name: 'Steering question' })).toBeNull();
  cleanup();
  sessionStorage.clear();
  renderWith(<SteeringQuestion archivedAs="2026-12-17-add-login" />);
  expect(screen.queryByRole('region', { name: 'Steering question' })).toBeNull();
});

test('spec scenario: cancel the confirmation', async () => {
  const { onClose } = renderDialog(finished);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalled();
  expect(posts).toEqual([]);
});

test('spec scenario: incomplete tasks offer Continue anyway instead of Archive', async () => {
  renderDialog(change);
  const conditions = screen.getByRole('list', { name: 'Archive conditions' });
  expect(conditions.textContent).toContain('2 tasks are not done');
  expect(conditions.textContent).not.toContain('All tasks are done');
  expect(screen.getByRole('button', { name: 'Continue anyway' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
});

test('spec scenario: a plan that was never reviewed offers Continue anyway', async () => {
  renderDialog(finished, 'none');
  const conditions = screen.getByRole('list', { name: 'Archive conditions' });
  expect(conditions.textContent).toContain('All tasks are done');
  expect(conditions.textContent).toContain('The plan is not approved yet');
  expect(screen.getByRole('button', { name: 'Continue anyway' })).toBeTruthy();
});

test('Continue anyway sends the reason and archives', async () => {
  answers['/api/changes/add-login/archive'] = {
    status: 200,
    body: { ok: true, archivedAs: '2026-12-17-add-login', warnings: [], output: '' },
  };
  renderDialog(change);
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: 'Continue anyway' }) as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.input(screen.getByLabelText('Reason for continuing anyway (optional)'), {
    target: { value: 'the rest moves to a follow-up' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue anyway' }));
  await waitFor(() =>
    expect(posts).toEqual([
      {
        url: '/api/changes/add-login/archive',
        body: { continueAnyway: { reason: 'the rest moves to a follow-up' } },
      },
    ]),
  );
});

test('spec scenario: everything met archives with no further consent', async () => {
  answers['/api/changes/add-login/archive'] = {
    status: 200,
    body: { ok: true, archivedAs: '2026-12-17-add-login', warnings: [], output: '' },
  };
  const { archive } = renderDialog(finished);
  const conditions = screen.getByRole('list', { name: 'Archive conditions' });
  expect(conditions.querySelectorAll('[data-met="true"]')).toHaveLength(2);
  expect(screen.queryByLabelText('Reason for continuing anyway (optional)')).toBeNull();
  await waitFor(() => expect((archive() as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(archive());
  await waitFor(() => expect(posts).toEqual([{ url: '/api/changes/add-login/archive', body: {} }]));
});

test('spec scenario: gate turned off still lists the conditions and archives directly', async () => {
  gets['/api/gates'] = { implement: true, archive: false };
  answers['/api/changes/add-login/archive'] = {
    status: 200,
    body: { ok: true, archivedAs: '2026-12-17-add-login', warnings: [], output: '' },
  };
  const { archive } = renderDialog(change);
  await screen.findByText('(turned off)');
  expect(screen.getByRole('list', { name: 'Archive conditions' }).textContent).toContain(
    '2 tasks are not done',
  );
  expect(screen.queryByRole('button', { name: 'Continue anyway' })).toBeNull();
  await waitFor(() => expect((archive() as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(archive());
  await waitFor(() => expect(posts).toEqual([{ url: '/api/changes/add-login/archive', body: {} }]));
});

test('a server refusal of a stale page shows what is missing and offers Continue anyway', async () => {
  answers['/api/changes/add-login/archive'] = {
    status: 409,
    body: {
      error: 'gate closed',
      gate: 'archive',
      missing: ['The plan changed since it was approved'],
    },
  };
  const { archive } = renderDialog(finished);
  await waitFor(() => expect((archive() as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(archive());
  expect(await screen.findByRole('button', { name: 'Continue anyway' })).toBeTruthy();
  expect(screen.getByRole('list', { name: 'Archive conditions' }).textContent).toContain(
    'The plan changed since it was approved',
  );
});
test('spec scenario: validation fails, then the archive is handed to the agent', async () => {
  answers['/api/changes/add-login/archive'] = {
    status: 200,
    body: { ok: false, error: 'user-auth MODIFIED failed', output: '{"status":[]}' },
  };
  const { archive } = renderDialog(finished);
  await waitFor(() => expect((archive() as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(archive());
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('add-login was not archived. user-auth MODIFIED failed');
  expect(alert.textContent).toContain('{"status":[]}');
  expect(alert.textContent).toContain('uses model tokens');
  expect(sessionStorage.getItem(STEERING_QUESTION_KEY)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Ask the agent to archive' }));
  await waitFor(() =>
    expect(posts.at(-1)).toEqual({
      url: '/api/requests',
      body: { kind: 'archive', change: 'add-login' },
    }),
  );
  expect(await screen.findByText('Request #7 sent to the agent.')).toBeTruthy();
});

test('spec scenario: CLI missing', async () => {
  gets['/api/cli'] = { available: false };
  const { archive } = renderDialog(finished);
  expect((await screen.findByRole('status')).textContent).toContain('openspec archive add-login');
  expect((archive() as HTMLButtonElement).disabled).toBe(true);
});

test('an onboarding request is labeled as the project setup', () => {
  renderWith(<RequestList requests={[request({ id: 1, kind: 'onboard', change: null })]} />);
  expect(screen.getByText('#1 Project setup')).toBeTruthy();
});

// add-request-models: the model of a request

const SONNET = { agent: 'claude', model: 'sonnet' } as const;

test.each<
  [string, Partial<Extract<AgentRequest['waiting'], { reason: 'model' }>>, string, string[]]
>([
  [
    'a busy lane',
    { running: true, requests: [5] },
    'Waits for Sonnet 5.6, which works on request #5',
    ['Cancel'],
  ],
  ['a lane that starts', { running: true }, 'Waits for Sonnet 5.6 to be free', ['Cancel']],
  ['no lane', {}, 'No running lane has Sonnet 5.6', ['Start Sonnet 5.6', 'Cancel']],
])('a request waits for its model: %s', (_name, waiting, text, buttons) => {
  renderWith(
    <RequestList
      requests={[
        request({
          id: 6,
          model: SONNET,
          modelName: 'Sonnet 5.6',
          waiting: { reason: 'model', ...SONNET, running: false, requests: [], ...waiting },
        }),
      ]}
    />,
  );
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByText('Sonnet 5.6')).toBeTruthy();
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(buttons);
});

test('spec scenario: "Start" asks for the lane, and a refusal is shown', async () => {
  const codex = { agent: 'codex', model: 'gpt' } as const;
  const url = '/api/requests/6/start-lane';
  answers[url] = { status: 503, body: { error: 'Codex was not found.' } };
  renderWith(
    <RequestList
      requests={[
        request({
          id: 6,
          model: codex,
          waiting: { reason: 'model', ...codex, running: false, requests: [] },
        }),
      ]}
    />,
  );
  // Without a name from its agent, the model's id.
  fireEvent.click(screen.getByRole('button', { name: 'Start gpt' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Codex was not found.');
  expect(posts).toEqual([{ url, body: {} }]);
});

/** A form with the models of Claude Code. */
function renderForm(kind: 'implement' | 'explore') {
  gets['/api/agents'] = { agents: [{ id: 'claude', name: 'Claude Code', installed: true }] };
  gets['/api/models/defaults'] = { coding: SONNET };
  const models = [
    { id: 'opus', name: 'Opus 5.6' },
    { id: 'sonnet', name: 'Sonnet 5.6' },
  ];
  answers['/api/models'] = { status: 200, body: { models: { claude: models } } };
  renderWith(
    <AgentChoiceProvider folder="/work/shop">
      <RequestForm kind={kind} change="add-login" />
    </AgentChoiceProvider>,
  );
}
const shownModel = (name: string) => screen.findByRole('button', { name: `Model: ${name}` });
const choose = async (from: string, to: string) => {
  fireEvent.click(await shownModel(from));
  fireEvent.click(screen.getByRole('option', { name: to }));
  await shownModel(to);
};
const sendForm = async () => {
  const sent = () => posts.filter(({ url }) => url === '/api/requests');
  const before = sent().length;
  fireEvent.click(screen.getByRole('button', { name: 'Send to agent' }));
  await waitFor(() => expect(sent()).toHaveLength(before + 1));
  return sent().at(-1)!.body as { model?: unknown };
};

test('spec scenarios: another model, or any free lane, once; then the default is shown again', async () => {
  renderForm('implement');
  await shownModel('Sonnet 5.6');
  // The default is left to the server.
  expect(await sendForm()).not.toHaveProperty('model');
  await choose('Sonnet 5.6', 'Opus 5.6');
  expect((await sendForm()).model).toEqual({ agent: 'claude', model: 'opus' });
  await shownModel('Sonnet 5.6');
  await choose('Sonnet 5.6', 'Any free lane');
  expect((await sendForm()).model).toBeNull();
  await shownModel('Sonnet 5.6');
});

test('spec scenario: a question has no default, and can get a model', async () => {
  renderForm('explore');
  await choose('Any free lane', 'Opus 5.6');
  fireEvent.input(screen.getByRole('textbox'), { target: { value: 'Why?' } });
  expect((await sendForm()).model).toEqual({ agent: 'claude', model: 'opus' });
});

test('spec scenario: an agent outside the dashboard uses its own model, and the form says so', async () => {
  const note = 'The terminal session uses its own model.';
  gets['/api/agent'] = { connected: true, connectedAt: null, waiting: false };
  renderForm('implement');
  expect(await screen.findByText(note)).toBeTruthy();
  await choose('Sonnet 5.6', 'Any free lane');
  expect(screen.queryByText(note)).toBeNull();
  cleanup();

  // A running lane comes before the terminal session, but not before a waiting agent.
  gets['/api/lanes'] = { defined: true, lanes: [{ id: 'lane-1', agent: 'claude' }] };
  gets['/api/session/lane-1'] = { state: 'ready', entries: [] };
  renderForm('implement');
  await shownModel('Sonnet 5.6');
  await waitFor(() => expect(screen.queryByText(note)).toBeNull());
  cleanup();
  gets['/api/agent'] = { connected: true, connectedAt: null, waiting: true };
  renderForm('implement');
  expect(await screen.findByText('The waiting agent uses its own model.')).toBeTruthy();
});
