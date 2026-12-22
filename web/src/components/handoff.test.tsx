// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LaneContext, LiveContext } from '../api/hooks';
import { type EventSourceLike, LiveData } from '../api/live';
import type { AgentRequest, SessionEntry } from '../api/types';
import { AgentChoiceProvider } from './agent-choice';
import { Notices } from './notices';
import { RequestList } from './requests';
import { PanelContext, PromptCard } from './session';

/* A paused request, its discussion and the question popup (add-design-handoff 3.2-3.4). */

let gets: Record<string, unknown>;
let posts: { url: string; body: Record<string, unknown> }[];
let answers: Record<string, { status: number; body: unknown }>;

const OPUS = { agent: 'claude', model: 'opus' } as const;
const DECISION = 'Write what we decided into the plan. Write no code.';
const STARTED = '2026-12-22T10:00:00.000Z';

function request(fields: Partial<AgentRequest> = {}): AgentRequest {
  return {
    id: 6,
    kind: 'implement',
    change: 'add-login',
    text: '',
    options: {},
    state: 'paused',
    pause: 'unfinished',
    pauseMessage: 'Database or memory?',
    left: ['2.1', '2.2'],
    lane: 'lane-2',
    order: 6,
    scope: ['code'],
    createdAt: STARTED,
    ...fields,
  };
}
const DISCUSSED = { discussion: { request: 7, lane: 'lane-1', session: STARTED } };

const openLane = vi.fn();
function show(children: ComponentChildren) {
  const live = new LiveData({
    connect: () =>
      ({ onopen: null, onmessage: null, onerror: null, close() {} }) as unknown as EventSourceLike,
    fetchJson: async (path) => {
      if (!(path in gets)) throw new Error(`unexpected GET ${path}`);
      return gets[path];
    },
  });
  live.start();
  return render(
    <LiveContext.Provider value={live}>
      <PanelContext.Provider value={{ open: false, setOpen: () => {}, lane: null, openLane }}>
        <AgentChoiceProvider folder="/work/shop">{children}</AgentChoiceProvider>
      </PanelContext.Provider>
    </LiveContext.Provider>,
  );
}
const list = (fields: Partial<AgentRequest> = {}) =>
  show(<RequestList requests={[request(fields)]} />);

const lane = (id: string, state: string, entries: unknown[] = []) => {
  gets[`/api/session/${id}`] = { state, startedAt: STARTED, entries, waiting: 0 };
};

beforeEach(() => {
  gets = {
    '/api/lanes': {
      defined: true,
      lanes: [
        { id: 'lane-1', ...OPUS },
        { id: 'lane-2', agent: 'claude', model: 'sonnet' },
      ],
    },
    '/api/models/defaults': { planning: OPUS },
    '/api/agent': { connected: false, connectedAt: null, waiting: false },
    '/api/agents': { agents: [{ id: 'claude', name: 'Claude Code', installed: true }] },
    '/api/priorities': { changes: [] },
    '/api/gates': { implement: true, archive: true },
    '/api/requests': { requests: [] },
  };
  lane('lane-1', 'ready');
  lane('lane-2', 'ready');
  posts = [];
  answers = {
    '/api/models': {
      status: 200,
      body: {
        models: {
          claude: [
            { id: 'opus', name: 'Opus 5.6' },
            { id: 'sonnet', name: 'Sonnet 5.6' },
          ],
        },
      },
    },
  };
  openLane.mockClear();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    posts.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    const answer = answers[url];
    return new Response(JSON.stringify(answer?.body ?? request()), {
      status: answer?.status ?? 201,
    });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const primary = () =>
  screen
    .getAllByRole('button')
    .filter((item) => item.className.includes('bg-accent') && item.textContent !== 'Send to agent')
    .map((item) => item.textContent);
const textbox = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your request' });
const sentTo = (url: string) => posts.filter((post) => post.url === url);
const send = async () => {
  const before = sentTo('/api/requests').length;
  press('Send to agent');
  await waitFor(() => expect(sentTo('/api/requests')).toHaveLength(before + 1));
  return sentTo('/api/requests').at(-1)!.body;
};
const formWithModel = async (name: string) => {
  press('Discuss');
  await screen.findByRole('button', { name: `Model: ${name}` });
};

// 3.2 The paused request

test.each<[string, Partial<AgentRequest>, string, string[]]>([
  ['just paused', {}, 'Discuss', ['Discuss', 'Continue']],
  [
    'paused without a message',
    { pauseMessage: undefined, pause: 'restarted' },
    'Continue',
    ['Discuss', 'Continue'],
  ],
  [
    'discussed',
    DISCUSSED,
    'Write the decision into the plan',
    ['Discuss', 'Write the decision into the plan', 'Continue'],
  ],
  [
    'with a changed plan',
    { ...DISCUSSED, planChanged: true },
    'Continue',
    ['Discuss', 'Write the decision into the plan', 'Continue'],
  ],
])('%s: the next step stands out', async (_name, fields, next, steps) => {
  list(fields);
  await waitFor(() => expect(button('Open Lane 2')).toBeTruthy());
  expect(primary()).toEqual([next]);
  const all = screen.getAllByRole('button').map((item) => item.textContent);
  expect(all.filter((name) => steps.includes(name!))).toEqual(steps);
  expect(screen.getByText('Tasks left: 2.1, 2.2')).toBeTruthy();
});

test('a long message is shortened until "Show all"', () => {
  list({ pauseMessage: `${'Why? '.repeat(60)}\n\nEnd.` });
  press('Show all');
  expect(button('Show less')).toBeTruthy();
});

test('spec scenario: the discussion is linked while its conversation runs', async () => {
  list(DISCUSSED);
  await screen.findByRole('button', { name: 'Open the discussion' });
  expect(screen.getByText('Discussed in Lane 1.')).toBeTruthy();
  press('Open the discussion');
  expect(openLane).toHaveBeenCalledWith('lane-1');
});

test('an ended or a waiting discussion says so, with no link', async () => {
  lane('lane-1', 'stopped');
  list(DISCUSSED);
  await screen.findByText('Discussed in Lane 1, which has ended.');
  expect(screen.queryByRole('button', { name: 'Open the discussion' })).toBeNull();
  cleanup();
  list({ discussion: { request: 7 } });
  expect(screen.getByText('Discussion #7 waits for a lane.')).toBeTruthy();
});

test('spec scenario: Continue shows the gate notice for a changed plan, with "Continue anyway"', async () => {
  const url = '/api/requests/6/continue';
  answers[url] = {
    status: 409,
    body: { error: 'x', gate: 'implement', missing: ['The plan is not approved yet'] },
  };
  list({ planChanged: true });
  press('Continue');
  await screen.findByText('The plan is not approved yet');
  delete answers[url];
  press('Continue anyway');
  await waitFor(() => expect(sentTo(url)).toHaveLength(2));
  expect(sentTo(url)[1]!.body).toEqual({ continueAnyway: {} });
});

test('Notices shows the message and the actions', async () => {
  show(<Notices changes={[]} requests={[request()]} />);
  expect(screen.getByText('Database or memory?')).toBeTruthy();
  press('Cancel');
  await waitFor(() => expect(posts.at(-1)?.url).toBe('/api/requests/6/cancel'));
  expect(button('Discuss')).toBeTruthy();
  expect(button('Continue')).toBeTruthy();
});

// 3.3 The filled-in form

test('spec scenario: the form is filled in, with the planning model chosen', async () => {
  list();
  await formWithModel('Opus 5.6');
  expect(textbox().value).toBe('Database or memory?');
  expect(await send()).toEqual({
    kind: 'explore',
    change: 'add-login',
    text: 'Database or memory?',
    model: OPUS,
    discusses: 6,
  });
});

test('spec scenarios: edited text and another model are what is sent', async () => {
  list();
  await formWithModel('Opus 5.6');
  fireEvent.input(textbox(), { target: { value: 'Database, or a file?' } });
  press('Model: Opus 5.6');
  fireEvent.click(screen.getByRole('option', { name: 'Sonnet 5.6' }));
  expect(await send()).toMatchObject({
    text: 'Database, or a file?',
    model: { agent: 'claude', model: 'sonnet' },
  });
});

test('spec scenario: without a default, any free lane', async () => {
  gets['/api/models/defaults'] = {};
  list();
  await formWithModel('Any free lane');
  expect((await send()).model).toBeNull();
});

test('the decision goes to the conversation of the discussion, with no model', async () => {
  list(DISCUSSED);
  await screen.findByRole('button', { name: 'Open the discussion' });
  press('Write the decision into the plan');
  expect(textbox().value).toBe(DECISION);
  expect(screen.getByText('Goes to Lane 1, which has the discussion.')).toBeTruthy();
  expect(await send()).toEqual({ kind: 'revise', change: 'add-login', text: DECISION, decides: 6 });
});

test('spec scenario: once that conversation ended, nothing is sent until it is described', async () => {
  lane('lane-1', 'stopped');
  list(DISCUSSED);
  await screen.findByText('Discussed in Lane 1, which has ended.');
  press('Write the decision into the plan');
  expect(screen.getByText(/conversation of the discussion has ended/)).toBeTruthy();
  expect(textbox().value).toBe('');
  press('Send to agent');
  await screen.findByRole('alert');
  expect(sentTo('/api/requests')).toEqual([]);
  fireEvent.input(textbox(), { target: { value: 'Use the database.' } });
  const body = await send();
  expect(body.text).toBe('Use the database.');
  expect(body).not.toHaveProperty('decides');
});

// 3.4 The question popup

const PROMPT = {
  seq: 2,
  at: STARTED,
  kind: 'prompt',
  id: 'q-1',
  tool: 'AskUserQuestion',
  summary: '',
  input: {},
  suggestions: [],
  status: 'open',
  questions: [{ question: 'Which storage?', options: [{ label: 'SQLite' }, { label: 'JSON' }] }],
} as Extract<SessionEntry, { kind: 'prompt' }>;

function popup(kind: AgentRequest['kind']) {
  lane('lane-2', 'waiting', [
    { seq: 1, at: STARTED, kind: 'user', text: 'go', requestId: 6 },
    PROMPT,
  ]);
  gets['/api/requests'] = { requests: [request({ kind, state: 'sent' })] };
  show(
    <LaneContext.Provider value="lane-2">
      <PromptCard prompt={PROMPT} />
    </LaneContext.Provider>,
  );
}

test('spec scenario: "Discuss" sends the question with its choices', async () => {
  popup('implement');
  fireEvent.click(await screen.findByRole('button', { name: 'Discuss' }));
  expect(textbox().value).toBe('Which storage?\n- SQLite\n- JSON');
  expect(screen.getByText('Sending stops this turn: request #6 pauses.')).toBeTruthy();
  await screen.findByRole('button', { name: 'Model: Opus 5.6' });
  expect(await send()).toMatchObject({ kind: 'explore', model: OPUS, discusses: 6 });
});

test('spec scenario: closing the form leaves the popup to be answered', async () => {
  popup('implement');
  fireEvent.click(await screen.findByRole('button', { name: 'Discuss' }));
  press('Close');
  expect(screen.queryByRole('textbox', { name: 'Your request' })).toBeNull();
  expect(sentTo('/api/requests')).toEqual([]);
  fireEvent.click(screen.getByRole('radio', { name: 'SQLite' }));
  press('Send answer');
  await waitFor(() => expect(posts.at(-1)?.url).toBe('/api/session/lane-2/prompts/q-1'));
});

test('a question outside an implement request does not offer it', async () => {
  popup('revise');
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(screen.queryByRole('button', { name: 'Discuss' })).toBeNull();
});
