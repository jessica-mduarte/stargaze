import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { writeConnection } from '../../src/stargaze/connection.js';
import {
  completeSessionRequests,
  deliverQueued,
  type SessionTarget,
} from '../../src/stargaze/dispatch.js';
import {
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
    },
  } satisfies SessionTarget;
  let seq = 0;
  return {
    target,
    sent,
    subscribe: (listener: (event: SessionEvent) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    endTurn(requestId?: number) {
      target.free = target.accepting;
      target.requestId = undefined;
      const entry = { seq: ++seq, at: '', kind: 'turn', outcome: 'done', requestId } as Entry;
      for (const listener of listeners) listener({ type: 'entry', entry });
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
