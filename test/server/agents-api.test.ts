import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { AGENTS } from '../../src/stargaze/agents.js';
import type { SessionSnapshot } from '../../src/stargaze/session.js';

/* `GET /api/agents` and the agent of `POST /api/session/:lane/start` (add-agent-choice 3.1, 3.2). */

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const fake = (name: string) => ({
  file: process.execPath,
  prefix: [join(import.meta.dirname, '..', 'stargaze', name)],
});

let root: string;
let home: string;
let stargaze: StargazeServer;
let base: string;

async function start() {
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.4.0',
    userDir: NO_USER_DIR,
    home,
    deliveryGapMs: 0,
    agentCommands: {
      claude: fake('fake-claude.mjs'),
      cursor: null,
      opencode: fake('fake-acp.mjs'),
      codex: fake('fake-codex.mjs'),
    },
    session: { mcpPollMs: 20, stopGraceMs: 500 },
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-agents-api-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-agents-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  await start();
});

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

async function post(path: string, body?: unknown) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: {
      Origin: base,
      'X-Stargaze-Token': stargaze.token,
      'Content-Type': 'application/json',
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const getJson = async <T>(path: string) => (await (await fetch(base + path)).json()) as T;
const session = () => getJson<SessionSnapshot>('/api/session/lane-1');

async function until(check: () => Promise<boolean>, ms = 5000) {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
const stateIs = (state: SessionSnapshot['state']) => async () => (await session()).state === state;

test('spec scenario: the agents list says which programs are installed', async () => {
  expect(await getJson('/api/agents')).toEqual({
    agents: [
      { id: 'claude', name: 'Claude Code', installed: true },
      { id: 'cursor', name: 'Cursor', installed: false },
      { id: 'opencode', name: 'OpenCode', installed: true },
      { id: 'codex', name: 'Codex', installed: true },
    ],
  });
});

test('a session starts with the chosen agent, and the next one may use another', async () => {
  expect((await post('/api/session/lane-1/start', { agent: 'codex' })).status).toBe(200);
  await until(stateIs('ready'));
  expect(await session()).toMatchObject({ agent: 'codex', sessionId: 'thr_fake' });
  expect((await post('/api/session/lane-1/start', { agent: 'opencode' })).status).toBe(409);

  await post('/api/session/lane-1/stop');
  expect((await post('/api/session/lane-1/start', { agent: 'opencode' })).status).toBe(200);
  await until(stateIs('ready'));
  expect(await session()).toMatchObject({ agent: 'opencode', sessionId: 'acp-session' });
  await post('/api/session/lane-1/message', { text: 'say:hi' });
  await until(async () => (await session()).entries.some((entry) => entry.kind === 'turn'));
});

test('no body or no agent starts Claude Code, as before', async () => {
  expect((await post('/api/session/lane-1/start')).status).toBe(200);
  await until(stateIs('ready'));
  expect((await session()).agent).toBe('claude');
});

test('spec scenario: a chosen agent that is not installed starts nothing', async () => {
  expect(await post('/api/session/lane-1/start', { agent: 'cursor' })).toEqual({
    status: 503,
    body: { error: AGENTS.cursor.notFound },
  });
  expect((await session()).state).toBe('none');
});

test('an unknown agent is refused', async () => {
  expect(await post('/api/session/lane-1/start', { agent: 'gemini' })).toEqual({
    status: 400,
    body: { error: 'Unknown agent' },
  });
});
