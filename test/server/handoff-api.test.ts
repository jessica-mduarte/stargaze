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
import { writeLanes } from '../../src/core/lanes.js';
import type { ListedRequest } from '../../src/server/requests.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { pauseInterrupted, planChanged } from '../../src/stargaze/parts.js';
import {
  type AgentRequest,
  createRequest,
  markSent,
  readRequest,
} from '../../src/stargaze/requests.js';
import type { SessionSnapshot } from '../../src/stargaze/session.js';

/* Pausing, discussing and continuing through the server, with real processes (add-design-handoff). */

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const TASKS =
  '## 1. Setup\n\n- [ ] 1.1 Module\n\n## 2. Server\n\n- [ ] 2.1 Routes\n- [ ] 2.2 Limit\n';
const CHANGED_LINE = 'The plan changed since you stopped: read it again first.';

let root: string;
let home: string;
let stargaze: StargazeServer;
let base: string;

const gates = (implement: boolean) =>
  writeFileSync(join(root, 'openspec', '.stargaze', 'gates.yaml'), `implement: ${implement}\n`);
const file = (name: string) => join(root, 'openspec', 'changes', 'add-login', name);
const edit = (name: string, change: (text: string) => string) =>
  writeFileSync(file(name), change(readFileSync(file(name), 'utf8')));
const tick = (...ids: string[]) =>
  edit('tasks.md', (text) =>
    ids.reduce((result, id) => result.replace(`[ ] ${id} `, `[x] ${id} `), text),
  );
const decidePlan = () => edit('design.md', (text) => `${text}\nSessions live in the database.\n`);

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-handoff-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-handoff-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  mkdirSync(join(root, 'agents'));
  gates(false);
  writeFileSync(file('tasks.md'), TASKS);
  writeLanes(root, [
    { id: 'lane-1', agent: 'claude', model: 'opus' },
    { id: 'lane-2', agent: 'claude', model: 'sonnet' },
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
 * `agents/<model>.do`: "end <message>" says it and finishes the turn, "ask <message>" says it and
 * asks a question, "die" ends the process. An interrupt finishes the turn; an answer does not.
 */
const AGENT = `import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
const at = process.argv.indexOf('--model');
const name = 'agents/' + (at < 0 ? 'default' : process.argv[at + 1]);
const out = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
const end = () => out({ type: 'result', subtype: 'success', is_error: false, session_id: 's' });
const say = (text) => out({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const questions = [{ question: 'Which storage?', options: [{ label: 'SQLite' }, { label: 'JSON files' }] }];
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
  const text = what.slice(4);
  if (text) say(text);
  if (what.startsWith('ask ')) {
    out({ type: 'control_request', request_id: 'q-1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions } } });
  } else end();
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

const session = async (lane: string) => (await call<SessionSnapshot>(`/api/session/${lane}`)).body;
const startLane = async (lane: string) => {
  expect((await call(`/api/session/${lane}/start`, {})).status).toBe(200);
  await until(async () => (await session(lane)).state === 'ready');
};
const restartLane = async (lane: string) => {
  await call(`/api/session/${lane}/stop`, {});
  await startLane(lane);
};
const tell = (model: string, what: string) =>
  writeFileSync(join(root, 'agents', `${model}.do`), what);
const received = (model: string) => {
  const path = join(root, 'agents', `${model}.log`);
  return existsSync(path)
    ? readFileSync(path, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as string)
    : [];
};

const SONNET = { agent: 'claude', model: 'sonnet' };
const OPUS = { agent: 'claude', model: 'opus' };
const post = (body: object) => call<AgentRequest>('/api/requests', body);
const implement = (extra: object = {}) =>
  post({ kind: 'implement', change: 'add-login', model: SONNET, ...extra });
const send = async (body: object) => {
  const sent = await post(body);
  expect(sent.status).toBe(201);
  return sent.body.id;
};
const read = (id: number) => readRequest(root, id)!;
const listed = async (id: number) =>
  (await call<{ requests: ListedRequest[] }>('/api/requests')).body.requests.find(
    (request) => request.id === id,
  )!;
const resume = (id: number, body: object = {}) => call(`/api/requests/${id}/continue`, body);
const approve = () =>
  call('/api/changes/add-login/reviews/decision', {
    scope: { type: 'change' },
    status: 'approved',
  });

/** An implement request that Sonnet ended with its tasks left and this message. */
async function paused(message = 'Database or memory?', extra: object = {}) {
  await startLane('lane-2');
  const id = (await implement(extra)).body.id;
  await until(() => received('sonnet').length === 1);
  tell('sonnet', `end ${message}`);
  await until(() => read(id).state === 'paused');
  return id;
}

const discuss = (about: number, extra: object = {}) =>
  post({
    kind: 'explore',
    change: 'add-login',
    text: 'Database or memory?',
    model: OPUS,
    discusses: about,
    ...extra,
  });
const decide = (about: number, extra: object = {}) =>
  post({
    kind: 'revise',
    change: 'add-login',
    text: 'Write what we decided into the plan. Write no code.',
    decides: about,
    ...extra,
  });

/** A paused request with a discussion that Opus answered in lane 1. */
async function discussed() {
  const id = await paused();
  await startLane('lane-1');
  expect((await discuss(id)).status).toBe(201);
  await until(() => received('opus').length === 1);
  tell('opus', 'end The database.');
  await until(async () => (await session('lane-1')).state === 'ready');
  return id;
}

test('spec scenario: the agent stops to ask; it is paused with the question and the tasks left', async () => {
  const id = await paused();
  expect(await listed(id)).toMatchObject({
    state: 'paused',
    pause: 'unfinished',
    pauseMessage: 'Database or memory?',
    left: ['1.1', '2.1', '2.2'],
  });
});

test('spec scenarios: done with everything ticked, or with the sections it was limited to', async () => {
  await startLane('lane-2');
  const limited = (await implement({ section: '1. Setup' })).body.id;
  await until(() => received('sonnet').length === 1);
  tick('1.1');
  tell('sonnet', 'end');
  await until(() => read(limited).state === 'done');
  const whole = (await implement()).body.id;
  await until(() => received('sonnet').length === 2);
  tick('2.1', '2.2');
  tell('sonnet', 'end');
  await until(() => read(whole).state === 'done');
});

test('a stopped or a failed turn pauses it, and other kinds are done as before', async () => {
  await startLane('lane-2');
  const stopped = (await implement()).body.id;
  await until(() => received('sonnet').length === 1);
  await call('/api/session/lane-2/interrupt', {});
  await until(() => read(stopped).state === 'paused');
  expect(read(stopped).pause).toBe('stopped');
  for (const [index, kind] of (['explore', 'revise'] as const).entries()) {
    const id = await send({ kind, change: 'add-login', text: 'x', model: SONNET });
    await until(() => received('sonnet').length === index + 2);
    tell('sonnet', 'end');
    await until(() => read(id).state === 'done');
  }
  const failed = (await implement({ replace: stopped })).body.id;
  await until(() => received('sonnet').length === 4);
  tell('sonnet', 'die');
  await until(() => read(failed).state === 'paused');
  expect(read(failed).pause).toBe('failed');
});

test('a server restart pauses it, and never one a terminal session received', async () => {
  await startLane('lane-2');
  const id = (await implement()).body.id;
  await until(() => received('sonnet').length === 1);
  await stargaze.close();
  expect(read(id)).toMatchObject({ state: 'paused', pause: 'restarted' });
  const terminal = createRequest(root, { kind: 'implement', change: 'add-export', text: '' });
  markSent(root, terminal.id);
  pauseInterrupted(root);
  expect(read(terminal.id).state).toBe('sent');
  await start();
});

test('the plan changes with an edited, added or removed file, not with a ticked task', async () => {
  const id = await paused();
  const changed = () => planChanged(root, read(id));
  expect(changed()).toBe(false);
  tick('1.1');
  expect(changed()).toBe(false);
  const design = readFileSync(file('design.md'), 'utf8');
  decidePlan();
  expect(changed()).toBe(true);
  writeFileSync(file('design.md'), design);
  mkdirSync(join(file('specs'), 'sessions'));
  writeFileSync(join(file('specs'), 'sessions', 'spec.md'), '# New\n');
  expect(changed()).toBe(true);
  rmSync(join(file('specs'), 'sessions'), { recursive: true });
  expect(changed()).toBe(false);
  rmSync(file('design.md'));
  expect(changed()).toBe(true);
});

test('spec scenarios: a changed plan must pass the gate again, and the agent is told', async () => {
  gates(true);
  await approve();
  const id = await paused();
  tick('1.1');
  decidePlan();
  const refused = await resume(id);
  expect(refused).toMatchObject({ status: 409, body: { gate: 'implement' } });
  expect(read(id).state).toBe('paused');
  await approve();
  expect((await resume(id)).status).toBe(200);
  await until(() => received('sonnet').length === 2);
  expect(received('sonnet')[1]).toBe(
    `Use openspec-apply-change on change add-login.\n${CHANGED_LINE}`,
  );
  expect(read(id)).not.toHaveProperty('planAtPause');
});

test('"Continue anyway" sends a changed plan that is not approved', async () => {
  gates(true);
  const id = await paused('Which?', { continueAnyway: {} });
  decidePlan();
  expect((await resume(id)).status).toBe(409);
  expect((await resume(id, { continueAnyway: { reason: 'later' } })).status).toBe(200);
  await until(() => received('sonnet').length === 2);
  expect(received('sonnet')[1]).toContain(CHANGED_LINE);
});

test('an unchanged plan is not gated again, and its message has no line about it', async () => {
  gates(true);
  await approve();
  const id = await paused();
  // A ticked task turns the approval stale, but the plan is the same.
  tick('1.1');
  expect((await resume(id)).status).toBe(200);
  await until(() => received('sonnet').length === 2);
  expect(received('sonnet')[1]).not.toContain(CHANGED_LINE);
});

test('with the gate off a changed plan goes at once, also for a delegated request', async () => {
  await startLane('lane-2');
  const id = await send({
    kind: 'implement',
    change: 'add-login',
    delegate: { lane: 'lane-2' },
  });
  await until(() => received('sonnet').length === 1);
  tell('sonnet', 'end Which?');
  await until(() => read(id).state === 'paused');
  expect(read(id).pauseMessage).toBe('Which?');
  decidePlan();
  expect((await resume(id)).status).toBe(200);
  await until(() => received('sonnet').length === 2);
  expect(received('sonnet')[1]).toContain(CHANGED_LINE);
});

test('spec scenario: Continue waits for a revise request, running or still in the queue', async () => {
  const id = await paused();
  await startLane('lane-1');
  const running = await send({ kind: 'revise', change: 'add-login', text: 'x', model: OPUS });
  const queued = await send({ kind: 'revise', change: 'add-login', text: 'y', model: OPUS });
  await until(() => received('opus').length === 1);
  expect((await resume(id)).status).toBe(200);
  expect((await listed(id)).waiting).toMatchObject({ reason: 'scope-conflict' });
  tell('opus', 'end');
  await until(() => received('opus').length === 2);
  expect(read(running).state).toBe('done');
  expect(received('sonnet')).toHaveLength(1);
  decidePlan();
  tell('opus', 'end');
  await until(() => received('sonnet').length === 2);
  expect(read(queued).state).toBe('done');
  expect(received('sonnet')[1]).toContain(CHANGED_LINE);
});

test('spec scenario: a paused request can be replaced, with another model', async () => {
  const id = await paused();
  expect(await implement()).toMatchObject({
    status: 409,
    body: { existing: id, replaceable: true },
  });
  await startLane('lane-1');
  const next = (await implement({ model: OPUS, replace: id })).body.id;
  expect(read(id).state).toBe('cancelled');
  await until(() => received('opus').length === 1);
  expect(read(next).state).toBe('sent');
});

test('spec scenarios: the discussion goes to the planning model and is recorded', async () => {
  const id = await paused();
  await startLane('lane-1');
  const talk = (await discuss(id)).body.id;
  await until(() => received('opus').length === 1);
  expect(received('opus')[0]).toBe(
    'Use openspec-explore on the text below for change add-login.\n\nDatabase or memory?',
  );
  expect(received('sonnet')).toHaveLength(1);
  expect(read(id)).toMatchObject({
    state: 'paused',
    discussion: { request: talk, lane: 'lane-1', session: (await session('lane-1')).startedAt },
  });
  tell('opus', 'end The database.');
  await until(() => read(talk).state === 'done');
  await call('/api/session/lane-1/message', { text: 'More?' });
  await until(() => received('opus').length === 2);
  tell('opus', 'end');
  expect(read(id).state).toBe('paused');
});

test('a discussion that waits for its model is recorded once a lane gets it', async () => {
  const id = await paused();
  const talk = (await discuss(id)).body.id;
  expect(read(id).discussion).toEqual({ request: talk });
  // It gets the request as soon as it is ready, so it is not waited for as ready.
  await call('/api/session/lane-1/start', {});
  await until(() => read(id).discussion?.lane === 'lane-1');
});

test('only a paused implement request of the same change can be discussed', async () => {
  await startLane('lane-2');
  const id = (await implement()).body.id;
  await until(() => received('sonnet').length === 1);
  // Working, with no question open.
  expect((await discuss(id)).status).toBe(409);
  tick('1.1', '2.1', '2.2');
  tell('sonnet', 'end');
  await until(() => read(id).state === 'done');
  expect((await discuss(id)).status).toBe(409);
  expect((await discuss(99)).status).toBe(404);
  const question = await send({ kind: 'explore', change: 'add-login', text: 'x', model: OPUS });
  expect((await discuss(question)).status).toBe(409);
  const other = createRequest(root, { kind: 'implement', change: 'add-export', text: '' });
  markSent(root, other.id, new Date(), 'lane-2');
  expect((await discuss(other.id)).status).toBe(400);
  expect((await discuss(id, { kind: 'verify' })).status).toBe(400);
});

/** Sonnet at work on an implement request, waiting on its question. */
async function asking() {
  await startLane('lane-2');
  await startLane('lane-1');
  const id = (await implement()).body.id;
  await until(() => received('sonnet').length === 1);
  tell('sonnet', 'ask I need a decision.');
  await until(async () => (await session('lane-2')).state === 'waiting');
  return id;
}

test('spec scenario: discussing a question stops the turn first, then asks Opus', async () => {
  const id = await asking();
  const sent = await discuss(id, { text: 'Which storage? SQLite or JSON files' });
  expect(sent.status).toBe(201);
  expect(read(id)).toMatchObject({
    state: 'paused',
    pause: 'stopped',
    pauseMessage: 'I need a decision.',
    discussion: { request: sent.body.id, lane: 'lane-1' },
  });
  await until(() => received('opus').length === 1);
  expect(received('opus')[0]).toContain('SQLite or JSON files');
});

test('a question answered in another tab in the meantime stops nothing and sends nothing', async () => {
  const id = await asking();
  const prompt = (await session('lane-2')).entries.find((entry) => entry.kind === 'prompt')!;
  // The agent works on after the answer.
  const answered = await call(`/api/session/lane-2/prompts/${(prompt as { id: string }).id}`, {
    answer: { kind: 'answers', answers: { 'Which storage?': 'SQLite' } },
  });
  expect(answered.status).toBe(200);
  expect((await discuss(id)).status).toBe(409);
  expect(read(id).state).toBe('sent');
  expect(received('opus')).toEqual([]);
  // Once it has paused, the same form can be sent.
  tell('sonnet', 'end');
  await until(() => read(id).state === 'paused');
  expect((await discuss(id)).status).toBe(201);
});

test('spec scenario: the decision goes to the lane of the discussion, not to another free one', async () => {
  writeLanes(root, [
    { id: 'lane-0', agent: 'claude', model: 'opus' },
    { id: 'lane-1', agent: 'claude', model: 'opus' },
    { id: 'lane-2', agent: 'claude', model: 'sonnet' },
  ]);
  const id = await discussed();
  await startLane('lane-0');
  const written = await decide(id);
  expect(written.status).toBe(201);
  await until(() => read(written.body.id).state === 'sent');
  expect(read(written.body.id)).toMatchObject({ lane: 'lane-1' });
  expect(read(written.body.id)).not.toHaveProperty('model');
});

test('a busy lane of the discussion keeps the decision waiting for it', async () => {
  const id = await discussed();
  await call('/api/session/lane-1/message', { text: 'busy' });
  const written = (await decide(id)).body.id;
  expect((await listed(written)).waiting).toMatchObject({ reason: 'lane-busy', lane: 'lane-1' });
  tell('opus', 'end');
  await until(() => read(written).state === 'sent');
});

test('spec scenario: an ended conversation is refused, and one that ends first is never replaced', async () => {
  const id = await discussed();
  await call('/api/session/lane-1/message', { text: 'busy' });
  const queued = (await decide(id)).body.id;
  await restartLane('lane-1');
  expect((await listed(queued)).waiting).toEqual({
    reason: 'conversation-ended',
    lane: 'lane-1',
  });
  expect(await decide(id)).toMatchObject({
    status: 409,
    body: { error: 'The conversation of the discussion has ended' },
  });
  await call(`/api/requests/${queued}/cancel`, {});
  // With the user's own words it goes by model.
  const described = await send({ kind: 'revise', change: 'add-login', text: 'Use the database' });
  await until(() => read(described).state === 'sent');
  expect(received('opus').join()).not.toContain('Write what we decided');
});

test('a removed lane of the discussion ends the conversation', async () => {
  const id = await discussed();
  await call('/api/session/lane-1/stop', {});
  expect((await call('/api/lanes/lane-1/remove', {})).status).toBe(200);
  expect((await decide(id)).status).toBe(409);
});
