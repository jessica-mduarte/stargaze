// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Router } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';
import { LiveContext } from '../api/hooks';
import { LiveData, type EventSourceLike } from '../api/live';
import type {
  ActiveChangeListItem,
  AgentId,
  AgentRequest,
  Phase,
  SessionEntry,
  SessionSnapshot,
  SessionState,
  WorkOrderResponse,
} from '../api/types';
import { AgentChoiceProvider, agentKey, modelKey } from './agent-choice';
import { currentRequest, LANES_KEY } from './lanes';
import { Notices, recommended } from './notices';
import { SessionButton, SessionPanel, SessionPanelProvider } from './session';

/* Several lanes in the conversation window, the top bar and Notices (add-agent-lanes 4.2, 4.3). */

interface FakeLane {
  id: string;
  agent: AgentId | null;
  model?: string;
  session: SessionSnapshot;
}

let lanes: FakeLane[];
let installed: AgentId[];
let requests: AgentRequest[];
let order: WorkOrderResponse['changes'];
let changes: ActiveChangeListItem[];
let posts: { url: string; body: unknown }[];
let failures: Record<string, string>;
let source: EventSourceLike;

const snapshot = (state: SessionState, entries: SessionEntry[] = []): SessionSnapshot => ({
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
});
const user = (seq: number, text: string, requestId?: number): SessionEntry => ({
  seq,
  at: '',
  kind: 'user',
  text,
  ...(requestId ? { requestId } : {}),
});
const turn = (seq: number): SessionEntry => ({ seq, at: '', kind: 'turn', outcome: 'done' });
const prompt = (seq: number): SessionEntry => ({
  seq,
  at: '',
  kind: 'prompt',
  id: `perm-${seq}`,
  tool: 'Write',
  summary: 'Write design.md',
  input: {},
  suggestions: [],
  status: 'open',
});
const request = (id: number, fields: Partial<AgentRequest> = {}): AgentRequest => ({
  id,
  kind: 'implement',
  change: 'add-login',
  text: '',
  options: {},
  state: 'sent',
  order: id,
  scope: [],
  createdAt: '2026-12-22T10:00:00.000Z',
  ...fields,
});
const change = (id: string, phase: Phase) =>
  ({
    id,
    name: id,
    phase,
    review: 'none',
    artifacts: [],
    progress: { completed: 0, total: 3, inProgress: 0 },
    gates: { implement: { open: true, missing: [] }, archive: { open: true, missing: [] } },
  }) as unknown as ActiveChangeListItem;

/** Lane 1 works on request 1, lane 2 waits for the user on request 2, lane 3 is stopped. */
const three = (): FakeLane[] => [
  {
    id: 'lane-1',
    agent: 'claude',
    session: snapshot('busy', [user(1, 'Implement it', 1)]),
  },
  {
    id: 'lane-2',
    agent: 'opencode',
    session: snapshot('waiting', [user(1, 'Revise it', 2), prompt(2)]),
  },
  {
    id: 'lane-3',
    agent: 'codex',
    session: snapshot('stopped', [{ seq: 1, at: '', kind: 'assistant', text: 'Earlier answer' }]),
  },
];

function renderLanes() {
  const live = new LiveData({
    connect: () => (source = { onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) => {
      if (path === '/api/lanes') {
        return {
          defined: lanes.some((lane) => lane.agent),
          lanes: lanes.map(({ id, agent, model }) => ({ id, agent, ...(model ? { model } : {}) })),
        };
      }
      const lane = lanes.find(({ id }) => path === `/api/session/${id}`);
      if (lane) return lane.session;
      if (path === '/api/agents') {
        const names = {
          claude: 'Claude Code',
          cursor: 'Cursor',
          opencode: 'OpenCode',
          codex: 'Codex',
        };
        return {
          agents: Object.entries(names).map(([id, name]) => ({
            id,
            name,
            installed: installed.includes(id as AgentId),
          })),
        };
      }
      if (path === '/api/requests') return { requests };
      if (path === '/api/priorities') return { changes: order, names: [], version: '' };
      if (path === '/api/agent') return { connected: false, connectedAt: null, waiting: false };
      if (path === '/api/project') return { name: 'sample', changes: [] };
      if (path === '/api/gates') return { implement: true, archive: true };
      throw new Error(`unexpected GET ${path}`);
    },
  });
  live.start();
  return render(
    <LiveContext.Provider value={live}>
      <Router hook={useHashLocation}>
        <AgentChoiceProvider folder="/work/shop">
          <SessionPanelProvider>
            <SessionButton />
            <Notices changes={changes} requests={requests} />
            <SessionPanel />
          </SessionPanelProvider>
        </AgentChoiceProvider>
      </Router>
    </LiveContext.Provider>,
  );
}

const posted = (url: string) => posts.filter((post) => post.url === url).map((post) => post.body);
const lanesChanged = () =>
  act(async () => {
    const data = JSON.stringify({ type: 'changed', scopes: ['lanes'] });
    source.onmessage?.(new MessageEvent('message', { data }));
  });
const topButton = () => screen.findByRole('button', { name: /open the conversation/ });
const list = () => within(screen.getByRole('navigation', { name: 'Lanes' }));
const panel = (name: string) => screen.findByRole('complementary', { name });
async function openLane(name: string) {
  fireEvent.click(await topButton());
  fireEvent.click(list().getByRole('button', { name: new RegExp(`^${name}`) }));
  return within(await panel(name));
}

beforeEach(() => {
  localStorage.clear();
  lanes = three();
  installed = ['claude', 'opencode', 'codex'];
  requests = [request(1), request(2, { kind: 'revise', change: 'add-search' })];
  order = [];
  changes = [];
  posts = [];
  failures = {};
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    posts.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    if (url === '/api/models') {
      const claude = [{ id: 'opus', name: 'Opus 5.6' }];
      const opencode = [{ id: 'x/one', name: 'One' }];
      return new Response(JSON.stringify({ models: { claude, opencode, codex: null } }));
    }
    if (failures[url])
      return new Response(JSON.stringify({ error: failures[url] }), { status: 503 });
    return new Response('{}', { status: 200 });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// 4.2 Each lane's state and conversation

test('one lane: the window is called Conversation and offers no removal', async () => {
  lanes = [{ id: 'lane-1', agent: null, session: snapshot('none') }];
  renderLanes();
  expect((await topButton()).textContent).toBe('No session, open the conversation');
  fireEvent.click(await topButton());
  const conversation = within(await panel('Conversation'));
  expect(await conversation.findByRole('button', { name: 'Start session' })).toBeTruthy();
  expect(conversation.queryByRole('button', { name: 'Remove lane' })).toBeNull();
  expect(list().getByRole('button', { name: 'Lane 1: Not started' })).toBeTruthy();
});

test('spec scenario: the top bar shows the lane that waits, and opens its prompt', async () => {
  renderLanes();
  const button = await topButton();
  expect(button.textContent).toBe('Waiting for you in Lane 2, open the conversation');
  fireEvent.click(button);
  const conversation = within(await panel('Lane 2'));
  fireEvent.click(conversation.getByRole('button', { name: 'Allow' }));
  await waitFor(() => expect(posted('/api/session/lane-2/prompts/perm-2')).toHaveLength(1));
});

test('spec scenario: one lane works, one is stopped; each has its conversation', async () => {
  renderLanes();
  const stopped = await openLane('Lane 3');
  expect(stopped.getByText('Earlier answer')).toBeTruthy();
  expect(await stopped.findByText('No session is running in this lane.')).toBeTruthy();
  fireEvent.click(stopped.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(posted('/api/session/lane-3/start')).toEqual([{ agent: 'codex' }]));

  fireEvent.click(list().getByRole('button', { name: 'Lane 1: Working' }));
  const working = within(await panel('Lane 1'));
  expect(working.getByText('Implement it')).toBeTruthy();
  expect(working.queryByRole('button', { name: 'Start session' })).toBeNull();
  fireEvent.input(working.getByRole('textbox', { name: 'Message to the agent' }), {
    target: { value: 'Hurry' },
  });
  fireEvent.click(working.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(posted('/api/session/lane-1/message')).toEqual([{ text: 'Hurry' }]));
});

test('the open list shows each lane with its agent, state and request, and is remembered', async () => {
  renderLanes();
  fireEvent.click(await topButton());
  fireEvent.click(list().getByRole('button', { name: 'Show lane details' }));
  await waitFor(() =>
    expect(
      list()
        .getAllByRole('button', { name: /^Lane/ })
        .map((button) => button.textContent),
    ).toEqual([
      'Lane 1 WorkingClaude Code#1 Implementadd-login',
      'Lane 2 Waiting for youOpenCode#2 Revise planadd-search',
      'Lane 3 StoppedCodex',
    ]),
  );
  expect(localStorage.getItem(LANES_KEY)).toBe('open');
});

test('the open list shows the model of each lane, by name once known', async () => {
  lanes[0]!.model = 'opus';
  lanes[1]!.model = 'not-listed';
  renderLanes();
  await openLane('Lane 3');
  fireEvent.click(list().getByRole('button', { name: 'Show lane details' }));
  expect(await list().findByText('Claude Code · Opus 5.6')).toBeTruthy();
  expect(list().getByText('OpenCode · not-listed')).toBeTruthy();
  expect(list().getByText('Codex')).toBeTruthy();
});

test('spec scenario: a second lane with a model, and the first keeps the remembered one', async () => {
  lanes = [{ id: 'lane-1', agent: null, session: snapshot('none') }];
  localStorage.setItem(agentKey('/work/shop'), 'claude');
  localStorage.setItem(modelKey('/work/shop'), 'opus');
  renderLanes();
  const form = await addForm();
  await choose(form, 'One');
  fireEvent.click(form.getByRole('button', { name: 'Add' }));
  await waitFor(() =>
    expect(posted('/api/lanes')).toEqual([
      { agent: 'opencode', model: 'x/one', first: 'claude', firstModel: 'opus' },
    ]),
  );
});

test('the current request is the running turn, never a finished one or typed text', () => {
  expect(currentRequest(snapshot('busy', [user(1, 'a', 4), turn(2), user(3, 'b', 5)]))).toBe(5);
  expect(currentRequest(snapshot('busy', [user(1, 'a', 4), turn(2), user(3, 'b')]))).toBe(
    undefined,
  );
  expect(currentRequest(snapshot('ready', [user(1, 'a', 4), turn(2)]))).toBe(undefined);
});

// 4.3 Adding, changing and removing lanes

const addForm = async () => {
  fireEvent.click(await topButton());
  fireEvent.click(list().getByRole('button', { name: 'Add lane' }));
  return within(screen.getByRole('form', { name: 'New lane' }));
};
const modelButton = (form: ReturnType<typeof within>) =>
  form.findByRole('button', { name: /^Model: / });
const choose = async (form: ReturnType<typeof within>, name: string) => {
  fireEvent.click(await modelButton(form));
  fireEvent.click(await form.findByRole('option', { name }));
};

test('spec scenario: a second lane is added, and the first keeps the remembered agent', async () => {
  lanes = [{ id: 'lane-1', agent: null, session: snapshot('none') }];
  localStorage.setItem(agentKey('/work/shop'), 'claude');
  renderLanes();
  const form = await addForm();
  const add = form.getByRole<HTMLButtonElement>('button', { name: 'Add' });
  expect(add.disabled).toBe(true);
  await choose(form, "OpenCode's default");
  fireEvent.click(add);
  await waitFor(() =>
    expect(posted('/api/lanes')).toEqual([{ agent: 'opencode', first: 'claude' }]),
  );
  lanes = three().slice(0, 2);
  await lanesChanged();
  expect(await list().findByRole('button', { name: /^Lane 2/ })).toBeTruthy();
  expect(screen.queryByRole('form', { name: 'New lane' })).toBeNull();
});

test('spec scenario: only installed agents are offered, and a refusal is shown', async () => {
  installed = ['claude', 'opencode'];
  failures['/api/lanes'] = 'OpenCode was not found.';
  renderLanes();
  const form = await addForm();
  fireEvent.click(await modelButton(form));
  await form.findByRole('option', { name: 'One' });
  expect(form.getAllByRole('option').map((option) => option.textContent)).toEqual([
    "Claude Code's default",
    'Opus 5.6',
    "OpenCode's default",
    'One',
  ]);
  fireEvent.click(form.getByRole('option', { name: "OpenCode's default" }));
  fireEvent.click(form.getByRole('button', { name: 'Add' }));
  expect((await form.findByRole('alert')).textContent).toBe('OpenCode was not found.');
});

test('spec scenario: with one agent installed, a lane is added without choosing', async () => {
  installed = ['claude'];
  lanes = [{ id: 'lane-1', agent: null, session: snapshot('none') }];
  renderLanes();
  const form = await addForm();
  expect((await modelButton(form)).textContent).toBe("Agent's default");
  fireEvent.click(form.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(posted('/api/lanes')).toEqual([{ agent: 'claude', first: 'claude' }]));
});

test('with no agent installed, the form says so and adds nothing', async () => {
  installed = [];
  renderLanes();
  const form = await addForm();
  expect(form.getByRole('alert').textContent).toContain('No supported agent was found');
  expect(form.getByRole<HTMLButtonElement>('button', { name: 'Add' }).disabled).toBe(true);
});

test('a stopped lane gets another agent or is removed; a running one offers neither', async () => {
  renderLanes();
  const stopped = await openLane('Lane 3');
  await choose(stopped, "Claude Code's default");
  await waitFor(() => expect(posted('/api/lanes/lane-3')).toEqual([{ agent: 'claude' }]));
  await choose(stopped, 'One');
  await waitFor(() =>
    expect(posted('/api/lanes/lane-3')[1]).toEqual({ agent: 'opencode', model: 'x/one' }),
  );
  fireEvent.click(stopped.getByRole('button', { name: 'Remove lane' }));
  await waitFor(() => expect(posted('/api/lanes/lane-3/remove')).toHaveLength(1));
  lanes = three().slice(0, 2);
  await lanesChanged();
  // The removed lane was shown: the first one takes its place.
  const first = within(await panel('Lane 1'));
  expect(first.queryByRole('button', { name: 'Remove lane' })).toBeNull();
  expect(first.queryByRole('button', { name: /^Model: / })).toBeNull();
});

test('spec scenario: a lane whose agent was removed waits for a choice', async () => {
  installed = ['claude', 'opencode'];
  renderLanes();
  const stopped = await openLane('Lane 3');
  expect((await modelButton(stopped)).textContent).toBe('Choose a model');
  expect(stopped.getByRole<HTMLButtonElement>('button', { name: 'Start session' }).disabled).toBe(
    true,
  );
});

test('with one agent left, a lane whose agent was removed starts with that one', async () => {
  installed = ['claude'];
  renderLanes();
  const stopped = await openLane('Lane 3');
  fireEvent.click(await stopped.findByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(posted('/api/session/lane-3/start')).toEqual([{ agent: 'claude' }]));
  expect(posted('/api/lanes/lane-3')).toEqual([{ agent: 'claude' }]);
});

// Notices on Home

const notices = () => within(screen.getByRole('region', { name: 'Notices' }));

test('spec scenario: Notices names the lane that waits, and Answer opens it', async () => {
  renderLanes();
  const answer = await notices().findByRole('button', { name: 'Answer Lane 2' });
  expect(notices().getByText('Lane 2 is waiting for you')).toBeTruthy();
  expect(notices().getByText('#2 Revise plan · add-search')).toBeTruthy();
  fireEvent.click(answer);
  expect(await panel('Lane 2')).toBeTruthy();
});

test('spec scenario: Notices recommends the next step of the first change in the work order', async () => {
  lanes = [{ id: 'lane-1', agent: null, session: snapshot('none') }];
  requests = [];
  changes = [change('add-b', 'ready-to-archive'), change('add-a', 'approved')];
  order = [
    { name: 'add-a', dependsOn: [] },
    { name: 'add-b', dependsOn: [] },
  ];
  renderLanes();
  expect(await notices().findByRole('link', { name: 'add-a' })).toBeTruthy();
  expect(notices().getByRole('button', { name: 'Implement' })).toBeTruthy();
  expect(notices().getByText('No lane is waiting for you.')).toBeTruthy();
});

test('spec scenario: changes with an open request, or that wait for another, are passed over', () => {
  const all = [
    change('add-a', 'approved'),
    change('add-b', 'approved'),
    change('add-c', 'in-review'),
  ];
  const waitsFor = (name: string, state: 'active' | 'archived') => ({
    name,
    dependsOn: [{ name: 'add-x', state }],
  });
  const plain = (name: string) => ({ name, dependsOn: [] });
  const pick = (list: WorkOrderResponse['changes'], busy: string[] = []) =>
    recommended(list, all, new Set(busy))?.id;
  expect(pick([plain('add-a'), plain('add-b')], ['add-a'])).toBe('add-b');
  expect(pick([waitsFor('add-a', 'active'), plain('add-b')])).toBe('add-b');
  expect(pick([waitsFor('add-a', 'archived'), plain('add-b')])).toBe('add-a');
  // Only implementing waits: a plan can be reviewed before.
  expect(pick([waitsFor('add-c', 'active'), plain('add-b')])).toBe('add-c');
  expect(pick([plain('add-a')], ['add-a'])).toBeUndefined();
});

test('a paused request is in Notices with its kind of pause, and opens its lane', async () => {
  const part = { lane: 'lane-3', sections: ['2. Server'], tasks: [], within: [] };
  requests = [
    request(6, { state: 'paused', pause: 'unfinished', part }),
    request(7, { state: 'paused', pause: 'unclear', change: 'add-search' }),
  ];
  lanes = lanes.map((lane) => ({ ...lane, session: snapshot('ready') }));
  renderLanes();
  await waitFor(() => expect(notices().getByText('Needs revision')).toBeTruthy());
  expect(notices().getByText('Problem found')).toBeTruthy();
  expect(notices().queryByText('No lane is waiting for you.')).toBeNull();
  expect(notices().getByRole('link', { name: 'add-search' }).getAttribute('href')).toContain(
    '/changes/add-search',
  );
  // Without a part there is no lane to open.
  fireEvent.click(notices().getByRole('button', { name: 'Open Lane 3' }));
  expect(await panel('Lane 3')).toBeTruthy();
});
