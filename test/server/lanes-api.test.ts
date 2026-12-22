import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { LANES_FILE, readLanes } from '../../src/core/lanes.js';
import type { Scope } from '../../src/core/project.js';
import type { LanesOverview } from '../../src/server/lanes.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import type { WatchOptions } from '../../src/server/watcher.js';
import { AGENTS, type AgentId } from '../../src/stargaze/agents.js';
import { claimRequest, finishRequest, readRequest } from '../../src/stargaze/requests.js';
import type { SessionSnapshot } from '../../src/stargaze/session.js';

/* The lanes endpoints, and requests that run in several lanes (add-agent-lanes 2.1-3.3). */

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
  root = mkdtempSync(join(tmpdir(), 'stargaze-lanes-api-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-lanes-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  // The plan gate is not what is tested here.
  writeFileSync(join(root, 'openspec', '.stargaze', 'gates.yaml'), 'implement: false\n');
  holding = { file: process.execPath, prefix: [holdingAgent()] };
  await start();
});

async function start(watch: WatchOptions | false = false) {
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
    watch,
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
  events = [];
  stargaze.onInvalidate((scopes) => events.push(scopes));
}

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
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
const add = (agent: string, first?: string) => call('/api/lanes', { agent, first });
const session = async (lane: string) => (await call<SessionSnapshot>(`/api/session/${lane}`)).body;
const written = () => existsSync(join(root, ...LANES_FILE.split('/')));
const put = (text: string) => writeFileSync(join(root, ...LANES_FILE.split('/')), text);

async function startLane(lane: string) {
  expect((await call(`/api/session/${lane}/start`, {})).status).toBe(200);
  await until(async () => (await session(lane)).state === 'ready');
}
/** Two lanes of the holding agent, both ready. */
async function twoLanes() {
  expect((await add('claude', 'claude')).status).toBe(201);
  await Promise.all([startLane('lane-1'), startLane('lane-2')]);
}
const send = async (kind: string, change: string | null, extra = {}) =>
  call('/api/requests', { kind, change, text: 'x', ...extra });
const idOf = async (...args: Parameters<typeof send>) => (await send(...args)).body.id as number;
const at = (id: number) => {
  const { state, lane } = readRequest(root, id)!;
  return lane ? `${state} ${lane}` : state;
};
const finish = (lane: string) => call(`/api/session/${lane}/interrupt`, {});
const waitingOf = async (id: number) =>
  (
    await call<{ requests: { id: number; waiting?: unknown }[] }>('/api/requests')
  ).body.requests.find((request) => request.id === id)?.waiting;

// 2.3 The lanes

test('spec scenario: a project with no lanes file has one lane, and no file is written', async () => {
  expect(await overview()).toMatchObject({
    defined: false,
    lanes: [{ id: 'lane-1', agent: null, session: { state: 'none' } }],
  });
  // The overview leaves out the entries, and the lane's own session keeps them.
  expect((await session('lane-1')).entries).toEqual([]);
  await startLane('lane-1');
  const { lanes } = await overview();
  expect(lanes[0]!.session).toMatchObject({ state: 'ready', agent: 'claude' });
  expect(lanes[0]!.session).not.toHaveProperty('entries');
  expect(written()).toBe(false);
});

test('spec scenario: a second lane is added; the file lists both and the page is told', async () => {
  const { status, body } = await add('opencode', 'claude');
  expect(status).toBe(201);
  expect(body).toMatchObject({ defined: true, lanes: [{ id: 'lane-1' }, { id: 'lane-2' }] });
  expect(readLanes(root)).toEqual({
    defined: true,
    lanes: [
      { id: 'lane-1', agent: 'claude' },
      { id: 'lane-2', agent: 'opencode' },
    ],
  });
  expect(events).toContainEqual(['lanes']);
  // From now on the file says which agent starts, not the browser.
  await call('/api/session/lane-2/start', { agent: 'claude' });
  expect((await session('lane-2')).agent).toBe('opencode');
});

test('the first lane keeps the agent of its running session', async () => {
  await startLane('lane-1');
  await add('opencode', 'opencode');
  expect((await overview()).lanes.map((lane) => lane.agent)).toEqual(['claude', 'opencode']);
});

test('spec scenario: a lane for an agent that is not installed is not added', async () => {
  expect(await add('codex', 'claude')).toEqual({
    status: 503,
    body: { error: AGENTS.codex.notFound },
  });
  expect((await add('claude', 'cursor')).status).toBe(503);
  expect((await add('gemini', 'claude')).status).toBe(400);
  expect((await add('claude')).status).toBe(400);
  expect(written()).toBe(false);
});

test('a stopped lane can get another agent, a running one cannot', async () => {
  const change = (lane: string, agent: AgentId) => call(`/api/lanes/${lane}`, { agent });
  expect((await change('lane-1', 'opencode')).status).toBe(409); // Not defined: the browser's.
  await add('claude', 'claude');
  await startLane('lane-1');
  const refused = await change('lane-1', 'opencode');
  expect(refused.status).toBe(409);
  expect(refused.body.error).toContain('Stop the session first');
  expect((await change('lane-2', 'codex')).status).toBe(503);
  expect((await change('lane-9', 'claude')).status).toBe(404);
  expect((await change('lane-2', 'opencode')).status).toBe(200);
  expect((await overview()).lanes.map((lane) => lane.agent)).toEqual(['claude', 'opencode']);
});

// add-lane-models 2.1 The lanes' models

const choices = async () => (await overview()).lanes.map(({ agent, model }) => [agent, model]);

test('spec scenario: adding a second lane saves both models, and each session runs its own', async () => {
  const body = { agent: 'claude', model: 'sonnet', first: 'claude', firstModel: 'opus' };
  expect((await call('/api/lanes', body)).status).toBe(201);
  expect(await choices()).toEqual([
    ['claude', 'opus'],
    ['claude', 'sonnet'],
  ]);
  await Promise.all([startLane('lane-1'), startLane('lane-2')]);
  expect((await session('lane-1')).model).toBe('opus');
  expect((await session('lane-2')).model).toBe('sonnet');
});

test('the first lane keeps the model of its running session', async () => {
  await call('/api/session/lane-1/start', { agent: 'claude', model: 'opus' });
  await until(async () => (await session('lane-1')).state === 'ready');
  expect((await session('lane-1')).model).toBe('opus');
  expect(written()).toBe(false);
  await call('/api/lanes', { agent: 'claude', first: 'claude', firstModel: 'sonnet' });
  expect(await choices()).toEqual([
    ['claude', 'opus'],
    ['claude', undefined],
  ]);
});

test('spec scenario: another agent without a model returns to its default', async () => {
  await call('/api/lanes', { agent: 'claude', model: 'opus', first: 'claude' });
  const change = (body: object) => call('/api/lanes/lane-2', body);
  expect((await change({ agent: 'claude', model: 'sonnet' })).status).toBe(200);
  expect((await choices())[1]).toEqual(['claude', 'sonnet']);
  await change({ agent: 'opencode' });
  expect((await choices())[1]).toEqual(['opencode', undefined]);
  expect((await change({ agent: 'claude', model: '--help' })).status).toBe(400);
  await startLane('lane-2');
  expect((await change({ agent: 'opencode', model: 'x' })).body.error).toContain(
    'Stop the session',
  );
});

test('spec scenarios: a stopped lane is removed, a running or the last one is not', async () => {
  const remove = (lane: string) => call(`/api/lanes/${lane}/remove`, {});
  expect((await remove('lane-1')).body.error).toBe('The last lane cannot be removed');
  await twoLanes();
  const refused = await remove('lane-2');
  expect(refused.status).toBe(409);
  expect(refused.body.error).toContain('Stop the session first');
  await call('/api/session/lane-2/stop', {});
  expect((await remove('lane-2')).status).toBe(200);
  expect((await overview()).lanes).toMatchObject([{ id: 'lane-1', session: { state: 'ready' } }]);
  expect((await call('/api/session/lane-2')).status).toBe(404);
  await call('/api/session/lane-1/stop', {});
  expect((await remove('lane-1')).body.error).toBe('The last lane cannot be removed');
});

test('a file that cannot be used is named, and nothing is written over it', async () => {
  put('lanes: [a\n');
  expect(await overview()).toMatchObject({
    defined: false,
    lanes: [{ id: 'lane-1' }],
    problem: expect.stringContaining('lanes.yaml is not valid YAML'),
  });
  expect((await add('claude', 'claude')).status).toBe(409);
  expect(readFileSync(join(root, ...LANES_FILE.split('/')), 'utf8')).toBe('lanes: [a\n');
});

test('a lane removed from the file by hand stays until its session stops', async () => {
  await twoLanes();
  put('lanes:\n  - { id: lane-1, agent: claude }\n');
  expect((await overview()).lanes.map((lane) => lane.id)).toEqual(['lane-1', 'lane-2']);
  expect((await call('/api/session/lane-2/stop', {})).status).toBe(200);
  expect((await overview()).lanes.map((lane) => lane.id)).toEqual(['lane-1']);
});

test('the lane endpoints are guarded like the others', async () => {
  for (const path of ['/api/lanes', '/api/lanes/lane-1/remove', '/api/session/lane-1/start']) {
    const response = await fetch(base + path, { method: 'POST', headers: { Origin: base } });
    expect(response.status).toBe(403);
  }
});

// 2.1, 2.2 A session per lane

test('spec scenarios: each lane has its own conversation, and one stops without the other', async () => {
  const seen: { type: string; lane?: string }[] = [];
  const controller = new AbortController();
  const stream = await fetch(`${base}/api/events`, { signal: controller.signal });
  void (async () => {
    let text = '';
    for await (const chunk of stream.body!.pipeThrough(new TextDecoderStream())) {
      text += chunk;
      const blocks = text.split('\n\n');
      text = blocks.pop()!;
      for (const block of blocks)
        if (block.startsWith('data: ')) seen.push(JSON.parse(block.slice('data: '.length)));
    }
  })().catch(() => {});

  await twoLanes();
  await call('/api/session/lane-2/message', { text: 'only here' });
  const users = async (lane: string) =>
    (await session(lane)).entries.filter((entry) => entry.kind === 'user').length;
  expect([await users('lane-1'), await users('lane-2')]).toEqual([0, 1]);
  await call('/api/session/lane-1/stop', {});
  expect((await session('lane-1')).state).toBe('stopped');
  expect((await session('lane-2')).state).toBe('busy');
  const lanes = () =>
    new Set(seen.flatMap((event) => (event.type === 'session' ? event.lane : [])));
  await until(() => lanes().size === 2);
  expect([...lanes()].sort()).toEqual(['lane-1', 'lane-2']);
  controller.abort();
});

test('spec scenario: closing the server ends the processes of two lanes', async () => {
  await twoLanes();
  await call('/api/session/lane-1/message', { text: 'work' });
  const pids = readdirSync(join(root, 'pids')).map(Number);
  expect(pids).toHaveLength(2);
  expect(pids.every(isAlive)).toBe(true);
  await stargaze.close();
  expect(pids.some(isAlive)).toBe(false);
});

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// 3.1, 3.2 Requests in several lanes

test('spec scenarios: two questions run in two lanes, and a third waits for one to finish', async () => {
  await twoLanes();
  const first = await idOf('explore', 'add-login');
  const second = await idOf('explore', 'add-export');
  const third = await idOf('propose', null);
  expect([at(first), at(second), at(third)]).toEqual(['sent lane-1', 'sent lane-2', 'queued']);
  expect(await waitingOf(third)).toEqual({ reason: 'no-lane', requests: [first, second] });
  await finish('lane-2');
  await until(() => at(third) === 'sent lane-2');
  expect(at(second)).toBe('done lane-2');
});

test('spec scenarios: a second code change waits with a lane free, then starts in it', async () => {
  await twoLanes();
  const first = await idOf('implement', 'add-login');
  const second = await idOf('implement', 'add-export');
  const revise = await idOf('revise', 'add-login');
  expect([at(first), at(second), at(revise)]).toEqual(['sent lane-1', 'queued', 'queued']);
  expect(await waitingOf(second)).toEqual({ reason: 'code-running', request: first });
  expect(await waitingOf(revise)).toEqual({
    reason: 'scope-conflict',
    request: first,
    change: 'add-login',
  });
  // Ending the session of the first one, not only its turn, lets the others go.
  await call('/api/session/lane-1/stop', {});
  await until(() => at(second) === 'sent lane-2');
  expect(await waitingOf(revise)).toEqual({ reason: 'no-lane', requests: [second] });
});

test('spec scenarios: an archive waits for everything, and nothing starts beside it', async () => {
  await twoLanes();
  const question = await idOf('explore', 'add-export');
  const archive = await idOf('archive', 'add-login');
  const later = await idOf('explore', null);
  const everything = (request: number) => ({ reason: 'scope-conflict', request, change: null });
  expect(await waitingOf(archive)).toEqual(everything(question));
  expect(await waitingOf(later)).toEqual(everything(archive));
  await finish('lane-1');
  await until(() => at(archive).startsWith('sent'));
  expect(await waitingOf(later)).toEqual(everything(archive));
});

test('cancelling or moving a request lets the ones behind it start', async () => {
  await twoLanes();
  await idOf('implement', 'add-export');
  const waiting = await idOf('implement', 'add-login');
  const behind = await idOf('revise', 'add-login');
  const cancelled = await idOf('verify', 'add-login');
  await call(`/api/requests/${cancelled}/cancel`, {});
  expect([at(waiting), at(behind)]).toEqual(['queued', 'queued']);
  await call(`/api/requests/${behind}/move`, { to: 'top' });
  await until(() => at(behind) === 'sent lane-2');
  expect(at(waiting)).toBe('queued');
});

test('a request taken by a waiting agent holds back the lanes until it is finished', async () => {
  const taken = await idOf('implement', 'add-login');
  claimRequest(root, taken);
  await twoLanes();
  const next = await idOf('implement', 'add-export');
  expect(await waitingOf(next)).toEqual({ reason: 'code-running', request: taken });
  finishRequest(root, taken);
  expect(await waitingOf(next)).toBeUndefined();
});

test('when another process finishes a request, the one behind it starts', async () => {
  await stargaze.close();
  await start({ settleMs: 20, coalesceMs: 20 });
  const taken = await idOf('implement', 'add-login');
  claimRequest(root, taken);
  await startLane('lane-1');
  const next = await idOf('implement', 'add-export');
  expect(at(next)).toBe('queued');
  finishRequest(root, taken);
  await until(() => at(next) === 'sent lane-1');
});

test('a request sent while a session is stopping stays in the queue', async () => {
  await startLane('lane-1');
  const stopping = call('/api/session/lane-1/stop', {});
  const id = await idOf('explore', null);
  await stopping;
  expect(at(id)).toBe('queued');
});

test('spec scenario: with every session stopped, a waiting request says no agent is connected', async () => {
  await startLane('lane-1');
  await call('/api/session/lane-1/message', { text: 'work' });
  const id = await idOf('explore', null);
  expect(await waitingOf(id)).toEqual({ reason: 'no-lane', requests: [] });
  await call('/api/session/lane-1/stop', {});
  expect(at(id)).toBe('queued');
  expect(await waitingOf(id)).toEqual({ reason: 'no-agent' });
});

// 3.3 Duplicate implement requests

test('an implement request running in the second lane refuses another for its change', async () => {
  await twoLanes();
  await call('/api/session/lane-1/message', { text: 'busy' });
  const id = await idOf('implement', 'add-login');
  expect(at(id)).toBe('sent lane-2');
  const refused = await send('implement', 'add-login', { replace: id });
  expect(refused.status).toBe(409);
  expect(refused.body).toMatchObject({ existing: id, replaceable: false });
  // The turn ends with its tasks open: the request pauses, and only replacing it sends another.
  await finish('lane-2');
  await until(() => at(id) === 'paused lane-2');
  const paused = await send('implement', 'add-login');
  expect(paused.body).toMatchObject({ existing: id, replaceable: true });
  expect((await send('implement', 'add-login', { replace: id })).status).toBe(201);
  expect(at(id)).toBe('cancelled lane-2');
});
