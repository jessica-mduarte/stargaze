import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { writeLanes } from '../../src/core/lanes.js';
import { writeConnection } from '../../src/stargaze/connection.js';
import {
  completeSessionRequests,
  deliverQueued,
  type SessionTarget,
  waitingReasons,
} from '../../src/stargaze/dispatch.js';
import { continueRequest } from '../../src/stargaze/parts.js';
import {
  cancelRequest,
  createRequest,
  moveRequest,
  readRequest,
  requestsDir,
  waitingMarker,
} from '../../src/stargaze/requests.js';
import type { Entry, SessionEvent } from '../../src/stargaze/session.js';
import { type FakeInbox, startFakeInbox } from './fake-inbox.js';

let root: string;
let home: string;
let inbox: FakeInbox | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-dispatch-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-dispatch-home-'));
});

afterEach(async () => {
  await inbox?.close();
  inbox = undefined;
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

/** A dashboard session stand-in that records what it was sent and can end turns. */
function fakeSession(accepting = true) {
  const listeners = new Set<(event: SessionEvent) => void>();
  const sent: { text: string; requestId?: number }[] = [];
  const target = {
    accepting,
    free: accepting,
    requestId: undefined as number | undefined,
    send(text: string, requestId?: number) {
      sent.push({ text, requestId });
      target.free = false;
      target.requestId = requestId;
      emit({
        type: 'entry',
        entry: { seq: ++seq, at: '', kind: 'user', text, requestId } as Entry,
      });
    },
  } satisfies SessionTarget;
  let seq = 0;
  const emit = (event: SessionEvent) => {
    for (const listener of listeners) listener(event);
  };
  return {
    target,
    sent,
    subscribe: (listener: (event: SessionEvent) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    endTurn(requestId?: number, outcome = 'done') {
      target.free = target.accepting;
      target.requestId = undefined;
      emit({
        type: 'entry',
        entry: { seq: ++seq, at: '', kind: 'turn', outcome, requestId } as Entry,
      });
    },
    endSession(state: 'stopped' | 'ended', reason: string) {
      emit({ type: 'state', snapshot: { state, reason } } as SessionEvent);
    },
  };
}

const implement = () =>
  createRequest(root, {
    kind: 'implement',
    change: 'add-login',
    text: '',
    options: { section: '2. Server' },
  });

test('session running: the request is sent to it without the closing line, then done', async () => {
  const session = fakeSession();
  completeSessionRequests(root, session.subscribe);
  const request = createRequest(root, { kind: 'revise', change: 'add-login', text: 'Use SQLite' });
  expect(await deliverQueued(root, home, 0, [{ id: 'lane-1', session: session.target }])).toEqual([
    request.id,
  ]);
  expect(session.sent).toEqual([
    {
      text: 'Use openspec-update-change on change add-login with the text below.\n\nUse SQLite',
      requestId: request.id,
    },
  ]);
  expect(readRequest(root, request.id)?.state).toBe('sent');
  session.endTurn(request.id);
  expect(readRequest(root, request.id)?.state).toBe('done');
});

test('two requests go to the session one at a time, in order, and finish with their own turns', async () => {
  const session = fakeSession();
  completeSessionRequests(root, session.subscribe);
  mkdirSync(join(root, 'openspec', 'changes', 'add-login'), { recursive: true });
  writeFileSync(
    join(root, 'openspec', 'changes', 'add-login', 'tasks.md'),
    '## 2. Server\n\n- [x] 2.1 Routes\n',
  );
  const first = implement();
  const second = createRequest(root, { kind: 'verify', change: 'add-login', text: '' });
  expect(await deliverQueued(root, home, 0, [{ id: 'lane-1', session: session.target }])).toEqual([
    first.id,
  ]);
  expect(session.sent.map((message) => message.requestId)).toEqual([first.id]);
  expect(session.sent[0]?.text).toBe(
    'Use openspec-apply-change on change add-login; stop after section 2. Server.',
  );
  session.endTurn(first.id);
  expect(readRequest(root, first.id)?.state).toBe('done');
  expect(readRequest(root, second.id)?.state).toBe('queued');
  expect(await deliverQueued(root, home, 0, [{ id: 'lane-1', session: session.target }])).toEqual([
    second.id,
  ]);
  expect(readRequest(root, second.id)?.state).toBe('sent');
  session.endTurn(); // A turn the user typed has no request.
  session.endTurn(second.id);
  expect(readRequest(root, second.id)?.state).toBe('done');
});

test('session busy: the request is held for it, not sent to the connected terminal session', async () => {
  inbox = await startFakeInbox();
  writeConnection(root, { address: inbox.address, token: 't' }, home);
  const session = fakeSession();
  session.target.free = false;
  const request = implement();
  expect(await deliverQueued(root, home, 0, [{ id: 'lane-1', session: session.target }])).toEqual(
    [],
  );
  expect(session.sent).toEqual([]);
  expect(inbox.connections).toBe(0);
  expect(readRequest(root, request.id)?.state).toBe('queued');
});

test('session stopped: the request goes to the connected terminal session', async () => {
  inbox = await startFakeInbox();
  writeConnection(root, { address: inbox.address, token: 't' }, home);
  const session = fakeSession(false);
  const request = implement();
  expect(await deliverQueued(root, home, 0, [{ id: 'lane-1', session: session.target }])).toEqual([
    request.id,
  ]);
  expect(session.sent).toEqual([]);
  const [text] = await inbox.waitFor(1);
  expect(text).toContain('(sent by the user from Stargaze, request 1)');
  expect(readRequest(root, request.id)?.state).toBe('sent');
});

test('a running wait process keeps the request queued, even with a session', async () => {
  const session = fakeSession();
  mkdirSync(requestsDir(root), { recursive: true });
  writeFileSync(waitingMarker(root, process.pid), JSON.stringify({ pid: process.pid }));
  const request = implement();
  expect(await deliverQueued(root, home, 0, [{ id: 'lane-1', session: session.target }])).toEqual(
    [],
  );
  expect(session.sent).toEqual([]);
  expect(readRequest(root, request.id)?.state).toBe('queued');
});

test('a turn end never finishes a request that was not sent to the session', async () => {
  const session = fakeSession();
  completeSessionRequests(root, session.subscribe);
  const request = implement();
  session.endTurn(request.id);
  expect(readRequest(root, request.id)?.state).toBe('queued');
});

// add-agent-lanes: several lanes

const ask = (change: string) => createRequest(root, { kind: 'explore', change, text: 'x' });
const twoLanes = () => {
  const [one, two] = [fakeSession(), fakeSession()];
  const lanes = [
    { id: 'lane-1', session: one.target },
    { id: 'lane-2', session: two.target },
  ];
  return { one, two, lanes };
};

test('two read-only requests start in two lanes, each in its own', async () => {
  const { one, two, lanes } = twoLanes();
  const [first, second] = [ask('add-login'), ask('add-search')];
  expect(await deliverQueued(root, home, 0, lanes)).toEqual([first.id, second.id]);
  expect(one.sent.map((message) => message.requestId)).toEqual([first.id]);
  expect(two.sent.map((message) => message.requestId)).toEqual([second.id]);
  expect(readRequest(root, first.id)).toMatchObject({ state: 'sent', lane: 'lane-1' });
  expect(readRequest(root, second.id)).toMatchObject({ state: 'sent', lane: 'lane-2' });
});

test('two code requests never run together, even with a lane free', async () => {
  const { one, two, lanes } = twoLanes();
  const first = implement();
  const second = createRequest(root, { kind: 'other', change: 'add-search', text: 'x' });
  expect(await deliverQueued(root, home, 0, lanes)).toEqual([first.id]);
  expect(await deliverQueued(root, home, 0, lanes)).toEqual([]);
  one.endTurn(first.id);
  expect(await deliverQueued(root, home, 0, lanes)).toEqual([second.id]);
  expect(two.sent).toEqual([]);
});

test('a stopped lane is passed over, and a free one behind it is used', async () => {
  const { one, two, lanes } = twoLanes();
  Object.assign(one.target, { accepting: false, free: false });
  const request = ask('add-login');
  expect(await deliverQueued(root, home, 0, lanes)).toEqual([request.id]);
  expect(two.sent).toHaveLength(1);
});

test('with no lane running, a terminal session gets everything, conflicts included', async () => {
  inbox = await startFakeInbox();
  writeConnection(root, { address: inbox.address, token: 't' }, home);
  const { one, two, lanes } = twoLanes();
  for (const lane of [one, two]) Object.assign(lane.target, { accepting: false, free: false });
  const requests = [implement(), implement()];
  expect(await deliverQueued(root, home, 0, lanes)).toEqual(requests.map(({ id }) => id));
  expect(readRequest(root, 1)).not.toHaveProperty('lane');
});

test('while its agent works, a request whose file was deleted holds back all the others', async () => {
  const { lanes } = twoLanes();
  const first = ask('add-login');
  await deliverQueued(root, home, 0, lanes);
  rmSync(join(requestsDir(root), `${first.id}.json`));
  ask('add-search');
  expect(await deliverQueued(root, home, 0, lanes)).toEqual([]);
});

test('spec scenario: a moved request is delivered first', async () => {
  const [first, second] = [implement(), implement()];
  moveRequest(root, second.id, 'top');
  const session = fakeSession();
  expect(await deliverQueued(root, home, 0, [{ id: 'lane-1', session: session.target }])).toEqual([
    second.id,
  ]);
  // The terminal session gets the rest in the same order.
  inbox = await startFakeInbox();
  writeConnection(root, { address: inbox.address, token: 't' }, home);
  const third = implement();
  moveRequest(root, third.id, 'top');
  expect(await deliverQueued(root, home, 0)).toEqual([third.id, first.id]);
});

// add-request-models: a model for a request

const OPUS = { agent: 'claude', model: 'opus' } as const;
const SONNET = { agent: 'claude', model: 'sonnet' } as const;

test('a revise and an implement request reach the lanes that run their models', async () => {
  const { one, two, lanes } = twoLanes();
  const running = [
    { ...lanes[0]!, runs: SONNET },
    { ...lanes[1]!, runs: OPUS },
  ];
  const base = { text: 'x', options: {} };
  const revise = createRequest(root, { ...base, kind: 'revise', change: 'a', model: OPUS });
  const code = createRequest(root, { ...base, kind: 'implement', change: 'b', model: SONNET });
  expect(await deliverQueued(root, home, 0, running)).toEqual([revise.id, code.id]);
  expect(two.sent.map((message) => message.requestId)).toEqual([revise.id]);
  expect(one.sent.map((message) => message.requestId)).toEqual([code.id]);
});

test('spec scenario: a terminal session gets a request whatever its model; wait keeps it', async () => {
  inbox = await startFakeInbox();
  writeConnection(root, { address: inbox.address, token: 't' }, home);
  const add = () =>
    createRequest(root, { kind: 'implement', change: 'a', text: '', model: SONNET });
  const request = add();
  expect(await deliverQueued(root, home, 0)).toEqual([request.id]);
  const none = () => Promise.resolve(false);
  const held = add();
  // With no agent at all, it names the model that can be started.
  expect((await waitingReasons(root, [], none)).get(held.id)).toEqual({
    reason: 'model',
    ...SONNET,
    running: false,
    requests: [],
  });
  writeFileSync(waitingMarker(root, process.pid), JSON.stringify({ pid: process.pid }));
  expect(await deliverQueued(root, home, 0)).toEqual([]);
  expect((await waitingReasons(root, [], none)).size).toBe(0);
});

// add-task-delegation: a request in parts

const TASKS = `## 1. Setup

- [ ] 1.1 Module

## 2. Server

- [ ] 2.1 Routes
- [ ] 2.2 Limit

## 3. Docs

- [ ] 3.1 Guide
`;
const tasksFile = () => join(root, 'openspec', 'changes', 'add-login', 'tasks.md');
const setTasks = (text: string) => writeFileSync(tasksFile(), text);
const tick = (...ids: string[]) =>
  setTasks(
    ids.reduce(
      (text, id) => text.replace(`[ ] ${id} `, `[x] ${id} `),
      readFileSync(tasksFile(), 'utf8'),
    ),
  );

/** Three lanes, and a request with section 2 for lane 2 and the rest for lane 1. */
function delegation(options: { section?: string } = {}) {
  mkdirSync(join(root, 'openspec', 'changes', 'add-login'), { recursive: true });
  setTasks(TASKS);
  const ids = ['lane-1', 'lane-2', 'lane-3'];
  writeLanes(
    root,
    ids.map((id) => ({ id, agent: 'claude' as const })),
  );
  const sessions = ids.map(() => fakeSession());
  for (const session of sessions) completeSessionRequests(root, session.subscribe);
  const lanes = ids.map((id, index) => ({ id, session: sessions[index]!.target }));
  const { id } = createRequest(root, {
    kind: 'implement',
    change: 'add-login',
    text: '',
    options: { ...options, delegate: { lane: 'lane-1', sections: { '2. Server': 'lane-2' } } },
  });
  return {
    id,
    lanes,
    sessions: sessions as [Fake, Fake, Fake],
    next: () => deliverQueued(root, home, 0, lanes),
    read: () => readRequest(root, id)!,
  };
}
type Fake = ReturnType<typeof fakeSession>;
const only = (what: string) =>
  `Use openspec-apply-change on change add-login; do only ${what}, then stop.`;

test('spec scenario: two lanes take turns, and the third receives nothing', async () => {
  const { id, sessions, next, read } = delegation();
  const [one, two, three] = sessions;
  expect(await next()).toEqual([id]);
  expect(read()).toMatchObject({ state: 'sent', lane: 'lane-1', part: { sections: ['1. Setup'] } });
  expect(await next()).toEqual([]);
  tick('1.1');
  expect(two.sent).toEqual([]);
  one.endTurn(id);
  expect(read()).toMatchObject({ state: 'queued', order: id });
  expect(read()).not.toHaveProperty('part');
  await next();
  expect(read()).toMatchObject({ state: 'sent', lane: 'lane-2' });
  tick('2.1', '2.2');
  two.endTurn(id);
  await next();
  tick('3.1');
  one.endTurn(id);
  expect(read().state).toBe('done');
  expect(read().finishedAt).toBeDefined();
  expect(one.sent.map((message) => message.text)).toEqual([
    only('section 1. Setup'),
    only('section 3. Docs'),
  ]);
  expect(two.sent).toEqual([{ text: only('section 2. Server'), requestId: id }]);
  expect(three.sent).toEqual([]);
});

test('spec scenario: limited to a section, it is done there', async () => {
  const { id, sessions, next, read } = delegation({ section: '2. Server' });
  await next();
  tick('1.1', '2.1', '2.2');
  sessions[0].endTurn(id);
  expect(read().state).toBe('done');
});

test('spec scenarios: an unticked task pauses it, and Continue sends what is left by then', async () => {
  const { id, sessions, next, read } = delegation();
  const [one, two] = sessions;
  await next();
  tick('1.1');
  one.endTurn(id);
  await next();
  tick('2.1');
  two.endTurn(id);
  expect(read()).toMatchObject({ state: 'paused', pause: 'unfinished', part: { lane: 'lane-2' } });
  expect(await next()).toEqual([]);
  // Another request can start meanwhile, and does not finish it.
  const question = ask('add-login');
  expect(await next()).toEqual([question.id]);
  one.endTurn(question.id);
  // The agent finishes after the user answered it.
  tick('2.2');
  two.endTurn();
  expect(read().state).toBe('paused');
  expect(continueRequest(root, id)?.state).toBe('queued');
  await next();
  expect(one.sent.at(-1)?.text).toBe(only('section 3. Docs'));
  expect(two.sent).toHaveLength(1);
});

test('a stopped or failed turn pauses it, even with every task ticked', async () => {
  for (const [outcome, pause] of [
    ['stopped', 'stopped'],
    ['error', 'failed'],
  ] as const) {
    const { id, sessions, next, read } = delegation();
    await next();
    tick('1.1');
    sessions[0].endTurn(id, outcome);
    expect(read()).toMatchObject({ state: 'paused', pause });
    cancelRequest(root, id);
  }
});

test('a session that ends in the middle of a part pauses it, and an idle one does not', async () => {
  for (const [state, reason, pause] of [
    ['ended', 'exit 3', 'failed'],
    ['stopped', 'user', 'stopped'],
    ['stopped', 'shutdown', 'restarted'],
  ] as const) {
    const { id, sessions, next, read } = delegation();
    sessions[0].endSession(state, reason);
    expect(read().state).toBe('queued');
    await next();
    sessions[0].endSession(state, reason);
    expect(read()).toMatchObject({ state: 'paused', pause });
    cancelRequest(root, id);
  }
});

test('tasks finished or unreadable while it waits: done, or paused as unclear', async () => {
  const finished = delegation();
  tick('1.1', '2.1', '2.2', '3.1');
  expect(await finished.next()).toEqual([]);
  expect(finished.read().state).toBe('done');
  const gone = delegation();
  rmSync(tasksFile());
  expect(await gone.next()).toEqual([]);
  expect(gone.read()).toMatchObject({ state: 'paused', pause: 'unclear' });
  // Continue changes nothing until the tasks can be read again.
  expect(continueRequest(root, gone.id)).toMatchObject({ state: 'paused', pause: 'unclear' });
  setTasks(TASKS);
  expect(continueRequest(root, gone.id)?.state).toBe('queued');
});

test('spec scenario: a terminal session never gets it, and it names its stopped lane', async () => {
  inbox = await startFakeInbox();
  writeConnection(root, { address: inbox.address, token: 't' }, home);
  const { id, sessions, next, read, lanes } = delegation();
  for (const { target } of sessions) Object.assign(target, { accepting: false, free: false });
  expect(await next()).toEqual([]);
  expect(inbox.connections).toBe(0);
  expect(read().state).toBe('queued');
  const connected = () => Promise.resolve(true);
  const reasons = await waitingReasons(root, lanes, connected);
  expect(reasons.get(id)).toEqual({ reason: 'lane-stopped', lane: 'lane-1' });
  // The other requests go to the terminal session past it.
  const question = ask('add-search');
  expect(await next()).toEqual([question.id]);
});

test('spec scenario: a waiting agent leaves it in the queue, and it says so', async () => {
  const { id, next, lanes } = delegation();
  const question = ask('add-search');
  writeFileSync(waitingMarker(root, process.pid), JSON.stringify({ pid: process.pid }));
  expect(await next()).toEqual([]);
  const reasons = await waitingReasons(root, lanes, () => Promise.resolve(false));
  expect(reasons.get(id)).toEqual({ reason: 'wait-agent' });
  expect(reasons.has(question.id)).toBe(false);
});

test('a part that waits for its busy lane holds its place against another code change', async () => {
  const { id, sessions, next, lanes } = delegation();
  sessions[0].target.free = false;
  const other = createRequest(root, { kind: 'other', change: null, text: 'x' });
  expect(await next()).toEqual([]);
  const reasons = await waitingReasons(root, lanes, () => Promise.resolve(false));
  expect(reasons.get(id)).toEqual({ reason: 'lane-busy', lane: 'lane-1', requests: [] });
  expect(reasons.get(other.id)).toEqual({ reason: 'code-running', request: id });
});
