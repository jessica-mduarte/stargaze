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
import { readLanes, writeLanes } from '../../src/core/lanes.js';
import type { ListedRequest } from '../../src/server/requests.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { type AgentRequest, readRequest, updateRequest } from '../../src/stargaze/requests.js';
import type { SessionSnapshot } from '../../src/stargaze/session.js';

/* Delegated requests through the server, with real agent processes (add-task-delegation 2.3-2.7). */

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const TASKS =
  '## 1. Setup\n\n- [ ] 1.1 Module\n\n## 2. Server\n\n- [ ] 2.1 Routes\n- [ ] 2.2 Limit\n\n' +
  '## 3. Docs\n\n- [ ] 3.1 Guide\n';

let root: string;
let home: string;
let stargaze: StargazeServer;
let base: string;

const gates = (implement: boolean) =>
  writeFileSync(join(root, 'openspec', '.stargaze', 'gates.yaml'), `implement: ${implement}\n`);
const tasksFile = () => join(root, 'openspec', 'changes', 'add-login', 'tasks.md');
const tick = (...ids: string[]) =>
  writeFileSync(
    tasksFile(),
    ids.reduce(
      (text, id) => text.replace(`[ ] ${id} `, `[x] ${id} `),
      readFileSync(tasksFile(), 'utf8'),
    ),
  );

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-delegation-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-delegation-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  mkdirSync(join(root, 'agents'));
  gates(false);
  writeFileSync(tasksFile(), TASKS);
  writeLanes(root, [
    { id: 'lane-1', agent: 'claude', model: 'opus' },
    { id: 'lane-2', agent: 'claude', model: 'sonnet' },
    { id: 'lane-3', agent: 'claude' },
  ]);
  writeFileSync(join(root, 'agent.mjs'), AGENT);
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
      claude: { file: process.execPath, prefix: [join(root, 'agent.mjs')] },
      cursor: null,
      opencode: null,
      codex: null,
    },
    session: { mcpPollMs: 20, stopGraceMs: 500 },
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
}

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  rmSync(home, { recursive: true, force: true });
});

/**
 * An agent that records each message in `agents/<model>.log`, then works until the test writes
 * `agents/<model>.do`: "end" finishes the turn, "die" ends the process.
 */
const AGENT = `import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
const at = process.argv.indexOf('--model');
const name = 'agents/' + (at < 0 ? 'default' : process.argv[at + 1]);
const out = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
const end = () => out({ type: 'result', subtype: 'success', is_error: false, session_id: 's' });
const input = createInterface({ input: process.stdin });
input.on('line', (line) => {
  const { type, request, request_id, message } = JSON.parse(line);
  if (type === 'user') appendFileSync(name + '.log', JSON.stringify(message.content) + '\\n');
  if (type !== 'control_request') return;
  const response = request.subtype === 'mcp_status' ? { mcpServers: [] } : {};
  out({ type: 'control_response', response: { subtype: 'success', request_id, response } });
  if (request.subtype === 'interrupt') end();
});
input.on('close', () => process.exit(0));
setInterval(() => {
  if (!existsSync(name + '.do')) return;
  const what = readFileSync(name + '.do', 'utf8');
  if (!what) return;
  rmSync(name + '.do');
  if (what === 'die') process.exit(3);
  end();
}, 10);
`;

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

async function until(check: () => boolean | Promise<boolean>, ms = 8000) {
  const deadline = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const startLane = async (lane: string) => {
  expect((await call(`/api/session/${lane}/start`, {})).status).toBe(200);
  await until(
    async () => (await call<SessionSnapshot>(`/api/session/${lane}`)).body.state === 'ready',
  );
};
const tell = (model: string, what: 'end' | 'die') =>
  writeFileSync(join(root, 'agents', `${model}.do`), what);
const received = (model: string) => {
  const path = join(root, 'agents', `${model}.log`);
  return existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n') : [];
};
const DELEGATE = { lane: 'lane-1', sections: { '2. Server': 'lane-2' } };
const body = (extra = {}) => ({ kind: 'implement', change: 'add-login', ...extra });
const send = async (extra: object = { delegate: DELEGATE }) => {
  const sent = await call<AgentRequest>('/api/requests', body(extra));
  expect(sent.status).toBe(201);
  return sent.body.id;
};
const read = (id: number) => readRequest(root, id)!;
const listed = async (id: number) =>
  (await call<{ requests: ListedRequest[] }>('/api/requests')).body.requests.find(
    (request) => request.id === id,
  )!;
const act = (id: number, action: string) => call(`/api/requests/${id}/${action}`, {});

test('spec scenario: two real lanes take turns with one gate check, the third gets nothing', async () => {
  gates(true);
  for (const lane of ['lane-1', 'lane-2', 'lane-3']) await startLane(lane);
  const refused = await call('/api/requests', body({ delegate: DELEGATE }));
  expect(refused.status).toBe(409);
  expect(refused.body.gate).toBe('implement');
  const id = await send({ delegate: DELEGATE, continueAnyway: {} });
  await until(() => received('opus').length === 1);
  expect((await listed(id)).delegated).toEqual({
    completed: 0,
    total: 4,
    part: { lane: 'lane-1', sections: ['1. Setup'], tasks: [] },
  });
  tick('1.1');
  tell('opus', 'end');
  await until(() => received('sonnet').length === 1);
  expect(received('sonnet')[0]).toContain('do only section 2. Server, then stop.');
  expect((await listed(id)).delegated).toMatchObject({ completed: 1, part: { lane: 'lane-2' } });
  // A new implement request is refused while a part runs, with nothing to replace.
  const second = await call('/api/requests', body());
  expect(second).toMatchObject({ status: 409, body: { existing: id, replaceable: false } });
  tick('2.1', '2.2');
  tell('sonnet', 'end');
  await until(() => received('opus').length === 2);
  tick('3.1');
  tell('opus', 'end');
  await until(() => read(id).state === 'done');
  expect(await listed(id)).not.toHaveProperty('delegated');
  expect(received('default')).toEqual([]);
  const skips = join(root, 'openspec', 'changes', 'add-login', '.stargaze', 'gates');
  expect(readdirSync(skips)).toHaveLength(1);
});

test('spec scenario: a turn stopped by the user pauses it; Continue sends the part again', async () => {
  await startLane('lane-1');
  const id = await send();
  expect((await act(id, 'continue')).status).toBe(409);
  await until(() => received('opus').length === 1);
  await call('/api/session/lane-1/interrupt', {});
  await until(() => read(id).state === 'paused');
  expect(await listed(id)).toMatchObject({ pause: 'stopped', delegated: { left: ['1.1'] } });
  expect((await act(id, 'continue')).status).toBe(200);
  await until(() => received('opus').length === 2);
  expect(received('opus')[1]).toBe(received('opus')[0]);
});

test('an agent that dies in the middle of a part pauses it, and its lane can be started again', async () => {
  await startLane('lane-1');
  const id = await send();
  await until(() => received('opus').length === 1);
  tell('opus', 'die');
  await until(() => read(id).state === 'paused');
  expect(read(id).pause).toBe('failed');
  await act(id, 'continue');
  expect((await listed(id)).waiting).toEqual({ reason: 'lane-stopped', lane: 'lane-1' });
  expect((await act(id, 'start-lane')).status).toBe(200);
  expect((await act(id, 'start-lane')).status).toBe(200);
  await until(() => received('opus').length === 2);
  expect(read(id)).toMatchObject({ state: 'sent', lane: 'lane-1' });
});

test('spec scenario: after a restart it is paused, and nothing is sent until Continue', async () => {
  await startLane('lane-1');
  const id = await send();
  await until(() => received('opus').length === 1);
  await stargaze.close();
  expect(read(id)).toMatchObject({ state: 'paused', pause: 'restarted' });
  // As if the server had been killed: nothing could be written then.
  updateRequest(root, id, { state: 'sent', pause: undefined });
  await start();
  expect(read(id)).toMatchObject({ state: 'paused', pause: 'restarted' });
  await startLane('lane-1');
  expect(read(id).state).toBe('paused');
  expect(received('opus')).toHaveLength(1);
  await act(id, 'continue');
  await until(() => received('opus').length === 2);
});

test('a delegation is checked before it is created, and takes no model', async () => {
  await call('/api/models/defaults', { coding: { agent: 'claude', model: 'sonnet' } });
  const refused = async (delegate: unknown, extra = {}) =>
    (await call('/api/requests', body({ delegate, ...extra }))).status;
  expect(await refused({ lane: 'lane-9' })).toBe(400);
  expect(await refused('lane-1')).toBe(400);
  expect(await refused({ lane: 'lane-1', sections: { '9. Gone': 'lane-2' } })).toBe(400);
  expect(await refused({ lane: 'lane-1', sections: [] })).toBe(400);
  expect(await refused({ lane: 'lane-1', tasks: { '2.1': 'lane-9' } })).toBe(400);
  expect(await refused({ lane: 'lane-1' }, { model: { agent: 'claude' } })).toBe(400);
  expect(await refused({ lane: 'lane-1' }, { kind: 'verify' })).toBe(400);
  const id = await send({ delegate: { ...DELEGATE, tasks: { '2.2': 'lane-3' } }, model: null });
  expect(read(id).options).toEqual({ delegate: { ...DELEGATE, tasks: { '2.2': 'lane-3' } } });
  expect(read(id)).not.toHaveProperty('model');
});

test('finished work cannot be assigned, nor a change delegated with one lane', async () => {
  tick('1.1', '2.1');
  stargaze.refresh();
  for (const delegate of [
    { lane: 'lane-1', sections: { '1. Setup': 'lane-2' } },
    { lane: 'lane-1', tasks: { '2.1': 'lane-2' } },
  ])
    expect((await call('/api/requests', body({ delegate }))).status).toBe(400);
  tick('2.2', '3.1');
  stargaze.refresh();
  const nothing = await call('/api/requests', body({ delegate: { lane: 'lane-1' } }));
  expect(nothing).toEqual({ status: 409, body: { error: 'No task is left to do.' } });
  writeLanes(root, [{ id: 'lane-1', agent: 'claude' }]);
  const one = await call('/api/requests', body({ delegate: { lane: 'lane-1' } }));
  expect(one.body.error).toBe('Delegating needs two or more lanes');
});

test('spec scenarios: a paused one refuses another, and can be replaced for the rest', async () => {
  const id = await send();
  updateRequest(root, id, { state: 'paused', pause: 'unfinished' });
  tick('1.1');
  stargaze.refresh();
  const refused = await call('/api/requests', body());
  expect(refused).toMatchObject({
    status: 409,
    body: {
      error: `Request #${id} to implement add-login is already paused.`,
      existing: id,
      replaceable: true,
    },
  });
  const next = await send({ delegate: { lane: 'lane-2' }, replace: id });
  expect(read(id).state).toBe('cancelled');
  expect((await listed(next)).delegated?.part).toEqual({
    lane: 'lane-2',
    sections: ['2. Server', '3. Docs'],
    tasks: [],
  });
});

test('spec scenario: a lane with unfinished delegated tasks stays, and names the request', async () => {
  const id = await send();
  for (const state of ['queued', 'paused'] as const) {
    updateRequest(root, id, { state });
    const refused = await call('/api/lanes/lane-2/remove', {});
    expect(refused.status).toBe(409);
    expect(refused.body.error).toContain(`Request #${id} still has tasks for this lane`);
  }
  expect((await call('/api/lanes/lane-3/remove', {})).status).toBe(200);
  // Its tasks are done: nothing needs the lane any more.
  tick('2.1', '2.2');
  expect((await call('/api/lanes/lane-2/remove', {})).status).toBe(200);
  expect(readLanes(root).lanes.map((lane) => lane.id)).toEqual(['lane-1']);
});

test('spec scenario: a lane deleted by hand is named, and the request can be cancelled', async () => {
  const id = await send({ delegate: { lane: 'lane-3' } });
  writeLanes(root, [
    { id: 'lane-1', agent: 'claude' },
    { id: 'lane-2', agent: 'claude' },
  ]);
  expect((await listed(id)).waiting).toEqual({ reason: 'lane-missing', lane: 'lane-3' });
  expect((await act(id, 'start-lane')).status).toBe(404);
  expect((await act(id, 'cancel')).status).toBe(200);
});
