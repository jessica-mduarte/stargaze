// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Router } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type { AgentId, AgentsResponse, SessionSnapshot, SetupResponse } from '../api/types';
import { SetupPage } from '../pages/setup';
import { AgentChoiceProvider, agentKey, NO_AGENT, pickAgent } from './agent-choice';
import { AgentStatusLine, CONNECT_LINE } from './requests';
import { SessionPanel, SessionPanelProvider } from './session';

/* The agent picker, its memory, the connect line and setup (add-agent-choice 4.1–4.3). */

const FOLDER = '/work/shop';
let installed: AgentId[];
let session: SessionSnapshot;
let posts: { url: string; body: unknown }[];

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
      if (path === '/api/session') return session;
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
  localStorage.clear();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    posts.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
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

const picker = () => screen.findByRole('combobox', { name: 'Agent' }) as Promise<HTMLSelectElement>;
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

test('the picker lists the installed agents; Start waits for a choice, then sends it', async () => {
  renderWith(<AgentStatusLine />);
  const select = await picker();
  expect([...select.options].map((option) => option.textContent)).toEqual([
    'Choose an agent',
    'Claude Code',
    'OpenCode',
    'Codex',
  ]);
  expect((await startButton()).disabled).toBe(true);
  fireEvent.change(select, { target: { value: 'codex' } });
  await waitFor(async () => expect((await startButton()).disabled).toBe(false));
  fireEvent.click(await startButton());
  await waitFor(() =>
    expect(posts.find((post) => post.url === '/api/session/start')?.body).toEqual({
      agent: 'codex',
    }),
  );
});

test('spec scenario: the choice is remembered for the project folder', async () => {
  localStorage.setItem(agentKey(FOLDER), 'opencode');
  renderWith(<AgentStatusLine />);
  expect((await picker()).value).toBe('opencode');
  fireEvent.change(await picker(), { target: { value: 'claude' } });
  expect(localStorage.getItem(agentKey(FOLDER))).toBe('claude');
});

test('spec scenario: a remembered agent that was removed is not chosen', async () => {
  localStorage.setItem(agentKey(FOLDER), 'cursor');
  renderWith(<AgentStatusLine />);
  expect((await picker()).value).toBe('');
});

test('one installed agent is chosen already and no picker is shown', async () => {
  installed = ['codex'];
  renderWith(<AgentStatusLine />);
  fireEvent.click(await startButton());
  await waitFor(() =>
    expect(posts.find((post) => post.url === '/api/session/start')?.body).toEqual({
      agent: 'codex',
    }),
  );
  expect(screen.queryByRole('combobox', { name: 'Agent' })).toBeNull();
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
  expect(screen.queryByRole('combobox', { name: 'Agent' })).toBeNull();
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
  await picker();
  expect(button.disabled).toBe(true);
  fireEvent.change(await picker(), { target: { value: 'claude' } });
  await waitFor(() => expect(screen.getByText('.claude/skills/')).toBeTruthy());
  fireEvent.change(await picker(), { target: { value: 'opencode' } });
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
    expect(posts.find((post) => post.url.includes('/api/session/prompts/'))?.body).toEqual({
      answer: { kind: 'allow', suggestion: 0 },
    }),
  );
});
