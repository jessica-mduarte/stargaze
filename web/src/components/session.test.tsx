// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Router } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';
import { LiveContext } from '../api/hooks';
import { LiveData, type EventSourceLike } from '../api/live';
import type {
  AgentStatus,
  SessionChange,
  SessionEntry,
  SessionSnapshot,
  SessionState,
} from '../api/types';
import { AgentStatusLine } from './requests';
import { SessionPanel, SessionPanelProvider, USAGE_KEY } from './session';

let session: SessionSnapshot;
let agent: AgentStatus;
let posts: { url: string; body: unknown }[];
let failures: Record<string, string>;
let source: EventSourceLike;

const snapshot = (
  state: SessionState,
  entries: SessionEntry[] = [],
  extra: Partial<SessionSnapshot> = {},
): SessionSnapshot => ({
  state,
  sessionId: null,
  agent: null,
  model: null,
  agentVersion: null,
  permissionMode: null,
  startedAt: null,
  cost: null,
  usage: null,
  reason: null,
  waiting: 0,
  entries,
  ...extra,
});

const notice: SessionEntry = { seq: 1, at: '', kind: 'notice', text: 'Session started.' };
const permission = (status: 'open' | 'allowed' = 'open'): SessionEntry => ({
  seq: 2,
  at: '',
  kind: 'prompt',
  id: 'perm-1',
  tool: 'Write',
  summary: 'Write openspec/changes/add-login/design.md',
  input: { file_path: 'design.md' },
  suggestions: [
    'accept edits for this session',
    'always allow Write in this project (saved in .claude/settings.local.json)',
  ],
  status,
});

function renderApp() {
  const live = new LiveData({
    connect: () => (source = { onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) => {
      if (path === '/api/lanes') return { defined: false, lanes: [{ id: 'lane-1', agent: null }] };
      if (path === '/api/session/lane-1') return session;
      if (path === '/api/agent') return agent;
      if (path === '/api/project') return { name: 'sample', changes: [] };
      throw new Error(`unexpected GET ${path}`);
    },
  });
  live.start();
  return render(
    <LiveContext.Provider value={live}>
      <Router hook={useHashLocation}>
        <SessionPanelProvider>
          <AgentStatusLine />
          <SessionPanel />
        </SessionPanelProvider>
      </Router>
    </LiveContext.Provider>,
  );
}

const sessionEvent = (event: SessionChange) =>
  act(() =>
    source.onmessage?.(
      new MessageEvent('message', {
        data: JSON.stringify({ type: 'session', lane: 'lane-1', event }),
      }),
    ),
  );

const posted = (url: string) => posts.filter((post) => post.url === url).map((post) => post.body);

async function openPanel() {
  fireEvent.click(await screen.findByRole('button', { name: /Open conversation|Answer/ }));
  return screen.findByRole('complementary', { name: 'Conversation' });
}

beforeEach(() => {
  localStorage.clear();
  session = snapshot('none');
  agent = { connected: false, connectedAt: null, waiting: false };
  posts = [];
  failures = {};
  const meta = document.createElement('meta');
  meta.name = 'stargaze-token';
  meta.content = 'page-token';
  document.head.append(meta);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    posts.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    if (failures[url])
      return new Response(JSON.stringify({ error: failures[url] }), { status: 503 });
    return new Response(JSON.stringify(session), { status: 200 });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.head.querySelector('meta[name="stargaze-token"]')?.remove();
});

// 6.4 The session in the shell's agent line

test('no session and no agent: Start session and the connect line are offered', async () => {
  renderApp();
  expect(await screen.findByText('No agent connected: requests stay queued.')).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Start session' })).toBeTruthy();
  expect(screen.getByText('! stargaze connect')).toBeTruthy();
});

test('Start session posts the start and opens the panel', async () => {
  renderApp();
  const start = await screen.findByRole('button', { name: 'Start session' });
  session = snapshot('starting', [notice]);
  fireEvent.click(start);
  await waitFor(() => expect(posted('/api/session/lane-1/start')).toHaveLength(1));
  await sessionEvent({
    type: 'state',
    snapshot: { ...snapshot('starting'), entries: undefined } as never,
  });
  await sessionEvent({ type: 'entry', entry: notice });
  expect(await screen.findByRole('complementary', { name: 'Conversation' })).toBeTruthy();
});

test('Claude Code not found: the error is shown and nothing opens', async () => {
  failures['/api/session/lane-1/start'] = 'Claude Code was not found.';
  renderApp();
  fireEvent.click(await screen.findByRole('button', { name: 'Start session' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Claude Code was not found.');
  expect(screen.queryByRole('complementary', { name: 'Conversation' })).toBeNull();
});

test.each<[SessionState, string]>([
  ['starting', 'Starting the agent…'],
  ['ready', 'Session ready.'],
  ['busy', 'The agent is working.'],
  ['waiting', 'The agent is waiting for you.'],
])('a %s session is shown instead of "No agent connected"', async (state, text) => {
  session = snapshot(state, [notice]);
  renderApp();
  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.queryByText('No agent connected: requests stay queued.')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Start session' })).toBeNull();
});

test('waiting for you: Answer opens the panel on the prompt', async () => {
  session = snapshot('waiting', [notice, permission()]);
  renderApp();
  const panel = await openPanel();
  expect(within(panel).getByRole('region', { name: 'Permission request' })).toBeTruthy();
});

test('a stopped session offers to start again and keeps its conversation', async () => {
  session = snapshot('stopped', [notice, { seq: 2, at: '', kind: 'assistant', text: 'Hello' }]);
  renderApp();
  expect(await screen.findByRole('button', { name: 'Start session' })).toBeTruthy();
  const panel = await openPanel();
  expect(within(panel).getByText('Hello')).toBeTruthy();
  expect(within(panel).queryByRole('textbox', { name: 'Message to the agent' })).toBeNull();
});

test('a connected terminal session is still shown next to the dashboard session', async () => {
  session = snapshot('ready', [notice]);
  agent = { connected: true, connectedAt: '2026-12-18T10:00:00.000Z', waiting: false };
  renderApp();
  expect(await screen.findByText('Session ready.')).toBeTruthy();
  expect(await screen.findByText(/A terminal session for sample is connected since/)).toBeTruthy();
});

// 6.2 The panel

test('Enter sends the message, Shift+Enter does not, and empty text is never sent', async () => {
  session = snapshot('ready', [notice]);
  renderApp();
  const panel = await openPanel();
  const box = within(panel).getByRole('textbox', {
    name: 'Message to the agent',
  }) as HTMLTextAreaElement;
  fireEvent.keyDown(box, { key: 'Enter' });
  fireEvent.input(box, { target: { value: '   ' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(posted('/api/session/lane-1/message')).toEqual([]);
  fireEvent.input(box, { target: { value: 'Which tasks are open?' } });
  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
  expect(posted('/api/session/lane-1/message')).toEqual([]);
  fireEvent.keyDown(box, { key: 'Enter' });
  await waitFor(() =>
    expect(posted('/api/session/lane-1/message')).toEqual([{ text: 'Which tasks are open?' }]),
  );
  await waitFor(() => expect(box.value).toBe(''));
});

test('the conversation shows each kind of entry; waiting messages are counted', async () => {
  session = snapshot(
    'busy',
    [
      notice,
      { seq: 2, at: '', kind: 'user', text: 'Implement it' },
      { seq: 3, at: '', kind: 'tool', text: 'Edited tasks.md' },
      { seq: 4, at: '', kind: 'tool', text: 'Command failed', error: true },
      { seq: 8, at: '', kind: 'tool', text: 'Edited design.md', replaced: true },
      { seq: 5, at: '', kind: 'assistant', text: 'Done with **section 1**.' },
      { seq: 6, at: '', kind: 'turn', outcome: 'stopped' },
      {
        seq: 7,
        at: '',
        kind: 'turn',
        outcome: 'error',
        error: 'Not logged in · Please run /login',
      },
    ],
    { waiting: 2, cost: 0.1412 },
  );
  renderApp();
  const panel = await openPanel();
  for (const text of [
    'Implement it',
    'Edited tasks.md',
    'Command failed',
    'Stopped by you.',
    'Not logged in · Please run /login',
    '2 messages wait for the current turn to end.',
  ])
    expect(within(panel).getByText(text)).toBeTruthy();
  expect(within(panel).getByText('section 1').tagName).toBe('STRONG');
  expect(within(panel).queryByText('Edited design.md')).toBeNull();
  // The cost is not shown in the panel (decided 2026-12-18; a usage view comes later).
  expect(within(panel).queryByText(/USD/)).toBeNull();
});

const turn = (seq: number, extra: object = {}): SessionEntry => ({
  seq,
  at: '',
  kind: 'turn',
  outcome: 'done',
  ...extra,
});

test('Usage is off by default; on, each turn and the session show tokens, never money', async () => {
  const usage = { input: 12000, output: 1500, cacheRead: 40000, cacheWrite: null };
  const total = { input: 12940, output: 1600, cacheRead: 40000, cacheWrite: 300 };
  session = snapshot(
    'ready',
    [
      notice,
      turn(2, { usage, cost: 0.14 }),
      turn(3, { usage: { input: 940, output: 100, cacheRead: 0, cacheWrite: 300 } }),
    ],
    { usage: total, cost: 0.14 },
  );
  renderApp();
  let panel = await openPanel();
  const toggle = within(panel).getByRole('switch', { name: 'Usage' });
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  expect(within(panel).queryByText(/ in · /)).toBeNull();

  fireEvent.click(toggle);
  expect(within(panel).getByText('Tokens: 12.0k in · 1.5k out · 40.0k cached')).toBeTruthy();
  expect(within(panel).getByText('Tokens: 940 in · 100 out · 300 cached')).toBeTruthy();
  expect(within(panel).getByText('Session: 12.9k in · 1.6k out · 40.3k cached')).toBeTruthy();
  expect(panel.textContent).not.toMatch(/USD|\$|0\.14|cost/i);

  // The browser remembers it.
  expect(localStorage.getItem(USAGE_KEY)).toBe('on');
  cleanup();
  renderApp();
  panel = await openPanel();
  expect(within(panel).getByText(/^Session: 12\.9k in/)).toBeTruthy();
  fireEvent.click(within(panel).getByRole('switch', { name: 'Usage' }));
  expect(within(panel).queryByText(/ in · /)).toBeNull();
});

test('Usage on, for an agent that reports none: said so, never a number', async () => {
  localStorage.setItem(USAGE_KEY, 'on');
  session = snapshot('ready', [notice, turn(2)]);
  renderApp();
  const panel = await openPanel();
  expect(within(panel).getByText('Tokens: not reported by this agent')).toBeTruthy();
  expect(within(panel).getByText('Session: not reported by this agent')).toBeTruthy();
});

test('Stop ends the turn and Stop session ends the session', async () => {
  session = snapshot('busy', [notice]);
  renderApp();
  const panel = await openPanel();
  fireEvent.click(within(panel).getByRole('button', { name: 'Stop' }));
  fireEvent.click(within(panel).getByRole('button', { name: 'Stop session' }));
  await waitFor(() => expect(posted('/api/session/lane-1/interrupt')).toHaveLength(1));
  await waitFor(() => expect(posted('/api/session/lane-1/stop')).toHaveLength(1));
});

test('an ended session shows Claude Code message and offers to start again', async () => {
  session = snapshot('ended', [notice], { reason: 'Not logged in · Please run /login' });
  renderApp();
  expect(await screen.findByText('Session ended: Not logged in · Please run /login')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Start session' })).toBeTruthy();
});

test('new entries arrive live', async () => {
  session = snapshot('busy', [notice]);
  renderApp();
  const panel = await openPanel();
  await sessionEvent({
    type: 'entry',
    entry: { seq: 2, at: '', kind: 'assistant', text: 'Streaming in' },
  });
  expect(within(panel).getByText('Streaming in')).toBeTruthy();
});

// 6.3 Permission and question cards

test.each<[string, unknown]>([
  ['Allow', { kind: 'allow' }],
  ['Allow, and accept edits for this session', { kind: 'allow', suggestion: 0 }],
  [
    'Allow, and always allow Write in this project (saved in .claude/settings.local.json)',
    { kind: 'allow', suggestion: 1 },
  ],
  ['Deny', { kind: 'deny' }],
])('%s sends its answer', async (label, answer) => {
  session = snapshot('waiting', [notice, permission()]);
  renderApp();
  const panel = await openPanel();
  const card = within(panel).getByRole('region', { name: 'Permission request' });
  expect(within(card).getByText('Write openspec/changes/add-login/design.md')).toBeTruthy();
  fireEvent.click(within(card).getByRole('button', { name: label }));
  await waitFor(() => expect(posted('/api/session/lane-1/prompts/perm-1')).toEqual([{ answer }]));
});

test('a question is answered with a chosen option or the user own text', async () => {
  session = snapshot('waiting', [
    notice,
    {
      seq: 2,
      at: '',
      kind: 'prompt',
      id: 'ask-1',
      tool: 'AskUserQuestion',
      summary: 'AskUserQuestion',
      input: {},
      suggestions: [],
      status: 'open',
      questions: [
        {
          question: 'Which storage?',
          options: [{ label: 'SQLite' }, { label: 'JSON files', description: 'Simple' }],
        },
        {
          question: 'Which tests?',
          multiSelect: true,
          options: [{ label: 'Unit' }, { label: 'E2E' }],
        },
      ],
    },
  ]);
  renderApp();
  const panel = await openPanel();
  const card = within(panel).getByRole('region', { name: 'Question from the agent' });
  const send = within(card).getByRole('button', { name: 'Send answer' }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.click(within(card).getByLabelText('SQLite'));
  fireEvent.click(within(card).getByLabelText('Unit'));
  fireEvent.click(within(card).getByLabelText('E2E'));
  fireEvent.input(
    within(card).getByRole('textbox', { name: 'Your own answer to: Which storage?' }),
    {
      target: { value: 'Postgres' },
    },
  );
  fireEvent.click(send);
  await waitFor(() =>
    expect(posted('/api/session/lane-1/prompts/ask-1')).toEqual([
      {
        answer: {
          kind: 'answers',
          answers: { 'Which storage?': 'Postgres', 'Which tests?': 'Unit, E2E' },
        },
      },
    ]),
  );
});

test('a prompt answered in another tab shows as answered, without buttons', async () => {
  session = snapshot('waiting', [notice, permission()]);
  renderApp();
  const panel = await openPanel();
  await sessionEvent({
    type: 'update',
    entry: { ...permission('allowed'), applied: 'accept edits for this session' } as SessionEntry,
  });
  const card = within(panel).getByRole('region', { name: 'Permission request' });
  expect(within(card).queryByRole('button', { name: 'Allow' })).toBeNull();
  expect(within(card).getByText('Allowed, and accept edits for this session')).toBeTruthy();
});
