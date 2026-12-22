import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { LANES_FILE } from '../../src/core/lanes.js';
import type { Scope } from '../../src/core/project.js';
import type { LanesOverview } from '../../src/server/lanes.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { AGENTS } from '../../src/stargaze/agents.js';
import { MODELS_FILE } from '../../src/stargaze/model-defaults.js';
import { type AgentRequest, readRequest, REQUEST_KINDS } from '../../src/stargaze/requests.js';
import type { SessionSnapshot } from '../../src/stargaze/session.js';

/* The default models, the model of a request and starting a lane for it (add-request-models). */

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const STARGAZE = join(import.meta.dirname, '..', 'stargaze');

let root: string;
let home: string;
let stargaze: StargazeServer;
let base: string;
let events: Scope[][];
let holding: { file: string; prefix: string[] };

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-model-api-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-model-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  // The plan gate is not what is tested here.
  writeFileSync(join(root, 'openspec', '.stargaze', 'gates.yaml'), 'implement: false\n');
  holding = { file: process.execPath, prefix: [holdingAgent()] };
  await start();
});

async function start() {
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.0.0',
    userDir: NO_USER_DIR,
    home,
    deliveryGapMs: 0,
    agentCommands: {
      claude: holding,
      cursor: null,
      opencode: { file: process.execPath, prefix: [join(STARGAZE, 'fake-acp.mjs')] },
      codex: null,
    },
    session: { mcpPollMs: 20, stopGraceMs: 500 },
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
  events = [];
  stargaze.onInvalidate((scopes) => events.push(scopes));
}

afterEach(async () => {
  await stargaze.close();
  // Windows keeps the folder until a process that was asked for its models has ended in it.
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  rmSync(home, { recursive: true, force: true });
});

/**
 * An agent that works on each message until it is interrupted, and writes its process id to
 * `pids/`. Only what a session needs from Claude Code's protocol.
 */
function holdingAgent(): string {
  const path = join(root, 'holding.mjs');
  mkdirSync(join(root, 'pids'));
  writeFileSync(
    path,
    `import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
writeFileSync(${JSON.stringify(join(root, 'pids'))} + '/' + process.pid, '');
const out = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
const input = createInterface({ input: process.stdin });
input.on('line', (line) => {
  const { type, request, request_id } = JSON.parse(line);
  if (type !== 'control_request') return;
  const response = request.subtype === 'mcp_status' ? { mcpServers: [] } : {};
  out({ type: 'control_response', response: { subtype: 'success', request_id, response } });
  if (request.subtype === 'interrupt')
    out({ type: 'result', subtype: 'success', is_error: false, session_id: 's' });
});
input.on('close', () => process.exit(0));
`,
  );
  return path;
}

async function call<T = Record<string, unknown>>(path: string, body?: unknown) {
  const response = await fetch(base + path, {
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: {
            Origin: base,
            'X-Stargaze-Token': stargaze.token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        }),
  });
  return { status: response.status, body: (await response.json()) as T };
}

async function until(check: () => boolean | Promise<boolean>, ms = 5000) {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const overview = async () => (await call<LanesOverview>('/api/lanes')).body;
const session = async (lane: string) => (await call<SessionSnapshot>(`/api/session/${lane}`)).body;
const written = () => existsSync(join(root, ...LANES_FILE.split('/')));
const modelsFile = () => join(root, ...MODELS_FILE.split('/'));

async function startLane(lane: string) {
  expect((await call(`/api/session/${lane}/start`, {})).status).toBe(200);
  await until(async () => (await session(lane)).state === 'ready');
}
const DEFAULTS = '/api/models/defaults';
const OPUS = { agent: 'claude', model: 'opus' };
const SONNET = { agent: 'claude', model: 'sonnet' };
const changeId = () => stargaze.model().changes[0]!.id;
const NO_CHANGE = ['propose', 'onboard'];
const send = async (kind: string, extra = {}) => {
  const change = NO_CHANGE.includes(kind) ? null : changeId();
  const { status, body } = await call<AgentRequest>('/api/requests', {
    kind,
    change,
    text: 'x',
    ...extra,
  });
  expect(status).toBe(201);
  return body;
};
const startFor = (id: number) => call(`/api/requests/${id}/start-lane`, {});
const waitingOf = async (id: number) =>
  (
    await call<{ requests: { id: number; waiting?: unknown }[] }>('/api/requests')
  ).body.requests.find((request) => request.id === id)?.waiting;
const lanesNow = async () =>
  (await overview()).lanes.map((lane) => [lane.id, lane.session.model, lane.session.state]);

// 1.2 The defaults

test('spec scenarios: defaults are set, one is cleared, and the page is told', async () => {
  expect(await call(DEFAULTS)).toEqual({ status: 200, body: {} });
  expect(existsSync(modelsFile())).toBe(false);
  expect((await call(DEFAULTS, { planning: OPUS })).body).toEqual({ planning: OPUS });
  expect((await call(DEFAULTS, { coding: SONNET })).status).toBe(200);
  expect((await call(DEFAULTS)).body).toEqual({ planning: OPUS, coding: SONNET });
  expect(events).toEqual([['models'], ['models']]);
  expect((await call(DEFAULTS, { coding: null })).body).toEqual({ planning: OPUS });
});

test('an unknown agent, a bad model name or no default at all is refused', async () => {
  for (const body of [
    { coding: { agent: 'gemini' } },
    { coding: { agent: 'claude', model: '-x' } },
    {},
    [],
  ])
    expect((await call(DEFAULTS, body)).status).toBe(400);
  expect(existsSync(modelsFile())).toBe(false);
  const unguarded = await fetch(base + DEFAULTS, { method: 'POST', headers: { Origin: base } });
  expect(unguarded.status).toBe(403);
});

test('spec scenario: an unusable file is named, applies no default and is not overwritten', async () => {
  writeFileSync(modelsFile(), 'coding: [');
  expect((await call(DEFAULTS)).body.problem).toContain('models.yaml is not valid YAML');
  const refused = await call(DEFAULTS, { coding: SONNET });
  expect(refused.status).toBe(409);
  expect(refused.body.error).toContain('Fix the file first');
  expect(readFileSync(modelsFile(), 'utf8')).toBe('coding: [');
  expect(await send('implement')).not.toHaveProperty('model');
});

// 1.3 The model of a request

test.each(REQUEST_KINDS)(
  '%s: no model is its default, null none, a chosen one is kept',
  async (kind) => {
    await call(DEFAULTS, { planning: OPUS, coding: SONNET });
    const expected = { propose: OPUS, revise: OPUS, implement: SONNET }[kind as string];
    const byDefault = await send(kind);
    expect(byDefault.model).toEqual(expected);
    expect(readRequest(root, byDefault.id)?.model).toEqual(expected);
    await call(`/api/requests/${byDefault.id}/cancel`, {});
    const any = await send(kind, { model: null });
    expect(any).not.toHaveProperty('model');
    await call(`/api/requests/${any.id}/cancel`, {});
    expect((await send(kind, { model: { agent: 'codex' } })).model).toEqual({ agent: 'codex' });
  },
);

test('spec scenario: a queued request keeps its model when the default changes', async () => {
  await call(DEFAULTS, { coding: SONNET });
  const { id } = await send('implement');
  await call(DEFAULTS, { coding: OPUS });
  expect(readRequest(root, id)?.model).toEqual(SONNET);
  const body = { kind: 'explore', change: null, text: 'x', model: 'opus' };
  expect((await call('/api/requests', body)).status).toBe(400);
});

test('a request file with an unusable model goes to any free lane', async () => {
  const { id } = await send('explore', { model: OPUS });
  const path = join(root, 'openspec', '.stargaze', 'requests', `${id}.json`);
  writeFileSync(path, readFileSync(path, 'utf8').replace('"claude"', '"gemini"'));
  expect(readRequest(root, id)).not.toHaveProperty('model');
});

// 2.3 Starting a lane for a request

test('a project without a lanes file starts its lane with the model and writes no file', async () => {
  const { id } = await send('implement', { model: SONNET });
  expect(await waitingOf(id)).toMatchObject({ reason: 'model', running: false });
  expect((await startFor(id)).status).toBe(200);
  await until(() => readRequest(root, id)?.state === 'sent');
  expect(await lanesNow()).toEqual([['lane-1', 'sonnet', 'busy']]);
  expect(readRequest(root, id)?.lane).toBe('lane-1');
  expect(written()).toBe(false);
});

test('spec scenario: a stopped lane with the model is started, and none is added', async () => {
  await call('/api/lanes', { ...SONNET, first: 'claude', firstModel: 'opus' });
  await startLane('lane-1');
  const { id } = await send('implement', { model: SONNET });
  expect(await waitingOf(id)).toMatchObject({ reason: 'model', running: false });
  await startFor(id);
  await until(() => readRequest(root, id)?.lane === 'lane-2');
  expect(await lanesNow()).toEqual([
    ['lane-1', 'opus', 'ready'],
    ['lane-2', 'sonnet', 'busy'],
  ]);
});

test('spec scenario: two clicks at once add one lane, and the first lane is not affected', async () => {
  await call('/api/session/lane-1/start', OPUS);
  await until(async () => (await session('lane-1')).state === 'ready');
  const { id } = await send('implement', { model: SONNET });
  const answers = await Promise.all([startFor(id), startFor(id)]);
  expect(answers.map(({ status }) => status)).toEqual([200, 200]);
  await until(() => readRequest(root, id)?.lane === 'lane-2');
  expect(await lanesNow()).toEqual([
    ['lane-1', 'opus', 'ready'],
    ['lane-2', 'sonnet', 'busy'],
  ]);
  expect(events).toContainEqual(['lanes', 'requests']);
});

test('spec scenario: an agent that is not installed is named, and no lane is added', async () => {
  await startLane('lane-1');
  const { id } = await send('explore', { model: { agent: 'codex', model: 'gpt' } });
  expect(await startFor(id)).toEqual({ status: 503, body: { error: AGENTS.codex.notFound } });
  expect((await overview()).lanes).toHaveLength(1);
  expect(written()).toBe(false);
});

test('only a queued request with a model starts a lane', async () => {
  const { id } = await send('explore');
  expect((await startFor(id)).status).toBe(409);
  await call(`/api/requests/${id}/cancel`, {});
  expect((await startFor(id)).status).toBe(409);
  expect((await startFor(99)).status).toBe(404);
});

// 3.4 The model's name, with its version

test('spec scenario: a request keeps the name its agent gives the model', async () => {
  const models = [{ value: 'sonnet', displayName: 'Sonnet 5.6' }];
  const agent = join(root, 'holding.mjs');
  writeFileSync(
    agent,
    readFileSync(agent, 'utf8').replace(': {};', `: { models: ${JSON.stringify(models)} };`),
  );
  // Not known yet: the agent is asked after the request was sent.
  const { id } = await send('explore', { model: SONNET });
  await until(() => readRequest(root, id)?.modelName === 'Sonnet 5.6');
  expect(events).toContainEqual(['requests']);
  // Known now: saved at once. A model the agent does not name has no name.
  expect((await send('verify', { model: SONNET })).modelName).toBe('Sonnet 5.6');
  expect(await send('verify', { model: OPUS })).not.toHaveProperty('modelName');
});
