// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Router } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type {
  AgentId,
  AgentsResponse,
  ModelsResponse,
  SessionSnapshot,
  SetupResponse,
} from '../api/types';
import { SetupPage } from '../pages/setup';
import { AgentChoiceProvider, agentKey, modelKey, NO_AGENT, pickAgent } from './agent-choice';
import { AgentStatusLine, CONNECT_LINE } from './requests';
import { SessionPanel, SessionPanelProvider } from './session';

/*
 * The model list and setup's agent picker, their memory and the connect line
 * (add-agent-choice 4.1–4.3, add-lane-models 3.1).
 */

const FOLDER = '/work/shop';
let installed: AgentId[];
let session: SessionSnapshot;
let posts: { url: string; body: unknown }[];
let models: ModelsResponse['models'];

const ALL: AgentsResponse['agents'] = [
  { id: 'claude', name: 'Claude Code', installed: false },
  { id: 'cursor', name: 'Cursor', installed: false },
  { id: 'opencode', name: 'OpenCode', installed: false },
  { id: 'codex', name: 'Codex', installed: false },
];

const snapshot = (state: SessionSnapshot['state']): SessionSnapshot => ({
  state,
  agent: null,
  sessionId: null,
  model: null,
  agentVersion: null,
  permissionMode: null,
  startedAt: null,
  cost: null,
  usage: null,
  reason: null,
  waiting: 0,
  entries: [],
});

function renderWith(children: preact.ComponentChildren) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) => {
      if (path === '/api/agents') {
        return {
          agents: ALL.map((agent) => ({ ...agent, installed: installed.includes(agent.id) })),
        };
      }
      if (path === '/api/lanes') return { defined: false, lanes: [{ id: 'lane-1', agent: null }] };
      if (path === '/api/session/lane-1') return session;
      if (path === '/api/agent') return { connected: false, connectedAt: null, waiting: false };
      if (path === '/api/project') return { name: 'shop', changes: [] };
      throw new Error(`unexpected GET ${path}`);
    },
  });
  live.start();
  return render(
    <LiveContext.Provider value={live}>
      <Router hook={useHashLocation}>
        <AgentChoiceProvider folder={FOLDER}>
          <SessionPanelProvider>{children}</SessionPanelProvider>
        </AgentChoiceProvider>
      </Router>
    </LiveContext.Provider>,
  );
}

beforeEach(() => {
  installed = ['claude', 'opencode', 'codex'];
  session = snapshot('none');
  posts = [];
  models = {
    claude: [
      { id: 'opus', name: 'Opus 5.6' },
      { id: 'sonnet', name: 'Sonnet 5.6' },
    ],
    opencode: [{ id: 'x/one two', name: 'One' }],
    codex: null,
  };
  localStorage.clear();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    posts.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    if (url === '/api/models') return new Response(JSON.stringify({ models }), { status: 200 });
    return new Response(
      JSON.stringify(url === '/api/setup/init' ? { ok: false, error: 'x', output: '' } : session),
      {
        status: 200,
      },
    );
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Setup's list of agents. */
const agentSelect = () =>
  screen.findByRole('combobox', { name: 'Agent' }) as Promise<HTMLSelectElement>;
/** The button that shows the chosen model and opens the list. */
const picker = () => screen.findByRole('button', { name: /^Model: / });
const chosen = async () => (await picker()).textContent;
/** Opens the list and waits for the models: each group with its options. */
const listed = async () => {
  fireEvent.click(await picker());
  await waitFor(() => expect(screen.queryByText('Looking for models…')).toBeNull());
  return screen.getAllByRole('group').map((group) => [
    group.getAttribute('aria-label'),
    ...within(group)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ]);
};
const pick = (name: string) => fireEvent.click(screen.getByRole('option', { name }));
const started = () =>
  waitFor(() => {
    const post = posts.find(({ url }) => url === '/api/session/lane-1/start');
    expect(post).toBeTruthy();
    return post!.body;
  });
const startButton = () =>
  screen.findByRole('button', { name: 'Start session' }) as Promise<HTMLButtonElement>;

test('pickAgent: the remembered installed agent, else the only installed one', () => {
  const list = ALL.map((agent) => ({ ...agent, installed: agent.id !== 'cursor' }));
  expect(pickAgent(list, 'codex')).toBe('codex');
  expect(pickAgent(list, 'cursor')).toBeNull();
  expect(pickAgent(list, null)).toBeNull();
  const one = ALL.map((agent) => ({ ...agent, installed: agent.id === 'opencode' }));
  expect(pickAgent(one, 'cursor')).toBe('opencode');
});

test('spec scenario: several agents are listed with their models; Start waits for a choice', async () => {
  renderWith(<AgentStatusLine />);
  expect(await chosen()).toBe('Choose a model');
  expect(await listed()).toEqual([
    ['Claude Code', "Claude Code's default", 'Opus 5.6', 'Sonnet 5.6'],
    ['OpenCode', "OpenCode's default", 'One'],
    ['Codex', "Codex's default"],
  ]);
  expect((await startButton()).disabled).toBe(true);
  pick("Codex's default");
  await waitFor(async () => expect((await startButton()).disabled).toBe(false));
  fireEvent.click(await startButton());
  await waitFor(() =>
    expect(posts.find((post) => post.url === '/api/session/lane-1/start')?.body).toEqual({
      agent: 'codex',
    }),
  );
});

test('spec scenario: the choice is remembered for the project folder', async () => {
  localStorage.setItem(agentKey(FOLDER), 'opencode');
  renderWith(<AgentStatusLine />);
  await waitFor(async () => expect(await chosen()).toBe("OpenCode's default"));
  await listed();
  pick("Claude Code's default");
  expect(localStorage.getItem(agentKey(FOLDER))).toBe('claude');
});

test('spec scenario: a remembered agent that was removed is not chosen', async () => {
  localStorage.setItem(agentKey(FOLDER), 'cursor');
  renderWith(<AgentStatusLine />);
  expect(await chosen()).toBe('Choose a model');
});

test('spec scenario: a model of another agent chooses that agent, and is remembered', async () => {
  const { unmount } = renderWith(<AgentStatusLine />);
  await listed();
  pick('One');
  expect(localStorage.getItem(agentKey(FOLDER))).toBe('opencode');
  expect(localStorage.getItem(modelKey(FOLDER))).toBe('x/one two');
  unmount();

  renderWith(<AgentStatusLine />);
  await waitFor(async () => expect(await chosen()).toBe('One'));
  fireEvent.click(await startButton());
  expect(await started()).toEqual({ agent: 'opencode', model: 'x/one two' });
});

test("spec scenario: another agent's default clears the model", async () => {
  localStorage.setItem(agentKey(FOLDER), 'claude');
  localStorage.setItem(modelKey(FOLDER), 'opus');
  renderWith(<AgentStatusLine />);
  await listed();
  expect(screen.getByRole('option', { selected: true }).textContent).toBe('Opus 5.6');
  pick("Codex's default");
  await waitFor(async () => expect(await chosen()).toBe("Codex's default"));
  fireEvent.click(await startButton());
  expect(await started()).toEqual({ agent: 'codex' });
});

test('spec scenario: one agent installed lists its default first, then its models', async () => {
  installed = ['claude'];
  renderWith(<AgentStatusLine />);
  expect(await listed()).toEqual([[null, "Agent's default", 'Opus 5.6', 'Sonnet 5.6']]);
  expect(await chosen()).toBe("Agent's default");
  pick('Sonnet 5.6');
  await waitFor(async () => expect(await chosen()).toBe('Sonnet 5.6'));
  fireEvent.click(await startButton());
  expect(await started()).toEqual({ agent: 'claude', model: 'sonnet' });
});

test('a remembered model the agent does not list stays chosen, never replaced', async () => {
  installed = ['claude'];
  localStorage.setItem(agentKey(FOLDER), 'claude');
  localStorage.setItem(modelKey(FOLDER), 'old-model');
  renderWith(<AgentStatusLine />);
  expect(await listed()).toEqual([
    [null, "Agent's default", 'Opus 5.6', 'Sonnet 5.6', 'old-model'],
  ]);
  expect(await chosen()).toBe('old-model');
});

test('the models are searched, and chosen with the keyboard', async () => {
  renderWith(<AgentStatusLine />);
  await listed();
  const input = screen.getByRole('combobox', { name: 'Search models' });
  fireEvent.input(input, { target: { value: 'nothing' } });
  await screen.findByText('No models match this search.');
  fireEvent.input(input, { target: { value: 'sonnet' } });
  await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(async () => expect(await chosen()).toBe('Sonnet 5.6'));
  expect(screen.queryByRole('listbox')).toBeNull();
});

test('the models are asked for only once the list is shown', async () => {
  renderWith(<SessionPanel />);
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Model: / })).toBeNull());
  expect(posts).toEqual([]);
});

test('spec scenario: one agent with unknown models is chosen already, with no list', async () => {
  installed = ['codex'];
  renderWith(<AgentStatusLine />);
  fireEvent.click(await startButton());
  await waitFor(() =>
    expect(posts.find((post) => post.url === '/api/session/lane-1/start')?.body).toEqual({
      agent: 'codex',
    }),
  );
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Model: / })).toBeNull());
});

test('spec scenario: no agent installed names the four programs and offers no Start', async () => {
  installed = [];
  renderWith(<AgentStatusLine />);
  expect((await screen.findByRole('alert')).textContent).toBe(NO_AGENT);
  expect(screen.queryByRole('button', { name: 'Start session' })).toBeNull();
});

test('spec scenario: the choice cannot change while a session runs', async () => {
  session = snapshot('ready');
  renderWith(<AgentStatusLine />);
  await screen.findByText('Session ready.');
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Model: / })).toBeNull());
});

test('spec scenario: the connect line shows only when Claude Code is chosen', async () => {
  localStorage.setItem(agentKey(FOLDER), 'claude');
  const { unmount } = renderWith(<AgentStatusLine />);
  expect(await screen.findByText(CONNECT_LINE)).toBeTruthy();
  unmount();

  localStorage.setItem(agentKey(FOLDER), 'codex');
  renderWith(<AgentStatusLine />);
  expect(await screen.findByText('No agent connected: requests stay queued.')).toBeTruthy();
  await picker();
  expect(screen.queryByText(CONNECT_LINE)).toBeNull();
});

test('spec scenario: setup for the chosen agent sends it and names its skills folder', async () => {
  const setup: SetupResponse = { setup: true, folder: FOLDER, cli: true };
  renderWith(<SetupPage setup={setup} onDone={() => {}} />);
  const button = (await screen.findByRole('button', {
    name: 'Set up OpenSpec here',
  })) as HTMLButtonElement;
  await agentSelect();
  expect(button.disabled).toBe(true);
  fireEvent.change(await agentSelect(), { target: { value: 'claude' } });
  await waitFor(() => expect(screen.getByText('.claude/skills/')).toBeTruthy());
  fireEvent.change(await agentSelect(), { target: { value: 'opencode' } });
  await waitFor(() => expect(screen.queryByText('.claude/skills/')).toBeNull());
  expect(screen.getByText('.agents/skills/')).toBeTruthy();
  fireEvent.click(button);
  await waitFor(() =>
    expect(posts.find((post) => post.url === '/api/setup/init')?.body).toEqual({
      agent: 'opencode',
    }),
  );
});

test('an ACP prompt shows its broader choice in the same card, without a product name', async () => {
  session = {
    ...snapshot('waiting'),
    agent: 'cursor',
    entries: [
      {
        seq: 1,
        at: '',
        kind: 'prompt',
        id: 'acp-3',
        tool: 'edit',
        summary: 'Edit design.md',
        input: { path: 'design.md' },
        suggestions: ['always allow this (the agent decides where this is kept)'],
        status: 'open',
      },
    ],
  };
  renderWith(
    <>
      <AgentStatusLine />
      <SessionPanel />
    </>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Answer' }));
  const card = await screen.findByRole('complementary', { name: 'Conversation' });
  expect(card.textContent).toContain('The agent wants to use Edit design.md.');
  expect(card.textContent).not.toMatch(/Cursor|Claude|Codex|OpenCode/);
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Allow, and always allow this (the agent decides where this is kept)',
    }),
  );
  await waitFor(() =>
    expect(posts.find((post) => post.url.includes('/api/session/lane-1/prompts/'))?.body).toEqual({
      answer: { kind: 'allow', suggestion: 0 },
    }),
  );
});
