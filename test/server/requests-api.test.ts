import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Scope } from '../../src/core/project.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { writeConnection } from '../../src/stargaze/connection.js';
import { ONBOARD_LINE } from '../../src/stargaze/inbox.js';
import {
  claimRequest,
  createRequest,
  readRequest,
  readRequests,
  requestsDir,
  waitingMarker,
} from '../../src/stargaze/requests.js';
import { messagesOf, startFakeInbox, type FakeInbox } from '../stargaze/fake-inbox.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let root: string;
let home: string;
let inbox: FakeInbox;
let stargaze: StargazeServer;
let base: string;
let events: Scope[][];

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-requests-api-'));
  home = mkdtempSync(join(tmpdir(), 'stargaze-home-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  inbox = await startFakeInbox();
  stargaze = createStargazeServer({
    root,
    webDir: root,
    version: '0.0.0',
    userDir: NO_USER_DIR,
    home,
    deliveryGapMs: 0,
  });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
  events = [];
  stargaze.onInvalidate((scopes) => events.push(scopes));
});

afterEach(async () => {
  await stargaze.close();
  await inbox.close();
  rmSync(root, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

const connect = () => writeConnection(root, { address: inbox.address, token: 'secret' }, home);

async function post(path: string, body: unknown = {}, headers: Record<string, string> = {}) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: {
      Origin: base,
      'X-Stargaze-Token': stargaze.token,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function get(path: string) {
  const response = await fetch(base + path);
  return { status: response.status, body: await response.json() };
}

test('with a session connected, a new request is delivered at once and marked sent', async () => {
  connect();
  const { status, body } = await post('/api/requests', {
    kind: 'revise',
    change: 'add-login',
    text: 'Use SQLite instead of JSON files',
  });
  expect(status).toBe(201);
  expect(body).toMatchObject({ id: 1, kind: 'revise', change: 'add-login', state: 'sent' });
  const [text] = await inbox.waitFor(1);
  expect(messagesOf(text!)).toEqual({
    token: 'secret',
    contents: [
      'Use openspec-update-change on change add-login with the text below.\n\n' +
        'Use SQLite instead of JSON files\n\n(sent by the user from Stargaze, request 1)',
    ],
  });
  expect(events).toContainEqual(['requests']);
});

test('with no session connected, a request stays queued and the agent reads as not connected', async () => {
  const { body } = await post('/api/requests', { kind: 'propose', text: 'CSV export' });
  expect(body).toMatchObject({ kind: 'propose', change: null, state: 'queued' });
  expect((await get('/api/agent')).body).toEqual({
    connected: false,
    connectedAt: null,
    waiting: false,
  });
});

test('a closed session reads as not connected and the request stays queued', async () => {
  connect();
  await inbox.close();
  inbox = await startFakeInbox();
  const { body } = await post('/api/requests', { kind: 'verify', change: 'add-login' });
  expect(body.state).toBe('queued');
  expect((await get('/api/agent')).body.connected).toBe(false);
});

test('a connected session reads as connected', async () => {
  const { connectedAt } = connect();
  expect((await get('/api/agent')).body).toEqual({ connected: true, connectedAt, waiting: false });
});

test('while a wait process serves the queue, nothing goes to the inbox', async () => {
  connect();
  mkdirSync(requestsDir(root), { recursive: true });
  writeFileSync(waitingMarker(root, process.pid), JSON.stringify({ pid: process.pid }));
  const { body } = await post('/api/requests', { kind: 'verify', change: 'add-login' });
  expect(body.state).toBe('queued');
  expect((await get('/api/agent')).body.waiting).toBe(true);
  expect(inbox.connections).toBe(1); // only the presence check
});

const approve = (change: string) =>
  post(`/api/changes/${change}/reviews/decision`, {
    scope: { type: 'change' },
    status: 'approved',
  });
const setImplementGate = (enabled: boolean) => {
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  writeFileSync(join(root, 'openspec', '.stargaze', 'gates.yaml'), `implement: ${enabled}\n`);
};
const skipRecords = (change: string) => {
  const dir = join(root, 'openspec', 'changes', change, '.stargaze', 'gates');
  return existsSync(dir)
    ? readdirSync(dir).map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')))
    : [];
};

test('spec scenario: an implement request without consent is refused and nothing is queued', async () => {
  const { status, body } = await post('/api/requests', { kind: 'implement', change: 'add-export' });
  expect(status).toBe(409);
  expect(body).toMatchObject({ gate: 'implement', missing: ['The plan is not approved yet'] });
  expect(body.error).toContain('The plan is not approved yet');
  expect(readRequests(root)).toEqual([]);
  expect(skipRecords('add-export')).toEqual([]);
});

test('spec scenario: with consent, the skip is recorded with its reason, then the request is queued', async () => {
  const { status, body } = await post('/api/requests', {
    kind: 'implement',
    change: 'add-export',
    continueAnyway: { reason: 'hotfix' },
  });
  expect(status).toBe(201);
  expect(body).toMatchObject({ kind: 'implement', change: 'add-export', state: 'queued' });
  expect(skipRecords('add-export')).toEqual([
    {
      gate: 'implement',
      at: expect.any(String),
      missing: ['The plan is not approved yet'],
      reason: 'hotfix',
    },
  ]);
  expect(events).toContainEqual(['gates:add-export']);
  // The change now reads as having a skipped gate.
  expect((await get('/api/changes/add-export')).body.gateSkipped).toBe(true);
});

test('an approved plan passes the implement gate with nothing recorded', async () => {
  await approve('add-export');
  const { status } = await post('/api/requests', { kind: 'implement', change: 'add-export' });
  expect(status).toBe(201);
  expect(skipRecords('add-export')).toEqual([]);
});

test('a disabled implement gate is never checked', async () => {
  setImplementGate(false);
  const { status } = await post('/api/requests', {
    kind: 'implement',
    change: 'add-export',
    continueAnyway: { reason: 'ignored' },
  });
  expect(status).toBe(201);
  expect(skipRecords('add-export')).toEqual([]);
});

test('only implement requests are gated', async () => {
  for (const kind of ['verify', 'archive'] as const) {
    expect((await post('/api/requests', { kind, change: 'add-export' })).status).toBe(201);
  }
  expect(
    (await post('/api/requests', { kind: 'revise', change: 'add-export', text: 'x' })).status,
  ).toBe(201);
  expect(skipRecords('add-export')).toEqual([]);
});

test('continueAnyway is validated', async () => {
  const bad = await post('/api/requests', {
    kind: 'implement',
    change: 'add-export',
    continueAnyway: { reason: 5 },
  });
  expect(bad.status).toBe(400);
  expect(readRequests(root)).toEqual([]);
});

test('implement can stop after a section of the change', async () => {
  await approve('add-login');
  const { body } = await post('/api/requests', {
    kind: 'implement',
    change: 'add-login',
    section: '2. Server',
  });
  expect(body.options).toEqual({ section: '2. Server' });
  const bad = await post('/api/requests', {
    kind: 'implement',
    change: 'add-login',
    section: '9. No',
  });
  expect(bad.status).toBe(400);
});

test('an onboard request is about the project and is delivered like the others', async () => {
  connect();
  const text = '## Product\nA shop for local bakeries.\n\n## Features\n- Order bread';
  const { status, body } = await post('/api/requests', { kind: 'onboard', text });
  expect(status).toBe(201);
  expect(body).toMatchObject({ kind: 'onboard', change: null, state: 'sent', text });
  const [message] = await inbox.waitFor(1);
  expect(messagesOf(message!).contents[0]).toBe(
    `${ONBOARD_LINE}\n\n${text}\n\n(sent by the user from Stargaze, request 1)`,
  );
  expect((await post('/api/requests', { kind: 'onboard', text: ' ' })).status).toBe(400);
  expect((await post('/api/requests', { kind: 'onboard', change: 'add-login', text })).status).toBe(
    400,
  );
});

test('an other request may be about the project, with no change', async () => {
  const { status, body } = await post('/api/requests', {
    kind: 'other',
    text: 'Write the Purpose of openspec/specs/user-auth/spec.md.',
  });
  expect(status).toBe(201);
  expect(body).toMatchObject({ kind: 'other', change: null });
});

test('input is validated', async () => {
  expect((await post('/api/requests', { kind: 'propose', text: '  ' })).status).toBe(400);
  expect((await post('/api/requests', { kind: 'dance', text: 'x' })).status).toBe(400);
  expect((await post('/api/requests', { kind: 'revise', text: 'x' })).status).toBe(400);
  expect(
    (await post('/api/requests', { kind: 'propose', change: 'add-login', text: 'x' })).status,
  ).toBe(400);
  expect((await post('/api/requests', { kind: 'verify', change: 'nope' })).status).toBe(404);
  expect(readRequests(root)).toEqual([]);
});

test('a POST from another origin is refused', async () => {
  const { status } = await post(
    '/api/requests',
    { kind: 'propose', text: 'x' },
    { Origin: 'http://evil.example' },
  );
  expect(status).toBe(403);
  expect(readRequests(root)).toEqual([]);
});

test("lists all requests, or one change's", async () => {
  await post('/api/requests', { kind: 'propose', text: 'CSV export' });
  await post('/api/requests', { kind: 'verify', change: 'add-login' });
  expect((await get('/api/requests')).body.requests).toHaveLength(2);
  expect(
    (await get('/api/requests?change=add-login')).body.requests.map((r: { id: number }) => r.id),
  ).toEqual([2]);
});

test('cancel and resend apply to queued requests only', async () => {
  await post('/api/requests', { kind: 'propose', text: 'one' });
  await post('/api/requests', { kind: 'propose', text: 'two' });
  expect((await post('/api/requests/1/cancel')).body.state).toBe('cancelled');
  expect((await post('/api/requests/1/cancel')).status).toBe(409);
  expect((await post('/api/requests/9/cancel')).status).toBe(404);
  connect();
  const resent = await post('/api/requests/2/resend');
  expect(resent.body.state).toBe('sent');
  expect(readRequest(root, 1)?.state).toBe('cancelled');
  expect((await post('/api/requests/2/resend')).status).toBe(409);
});

// hold-queued-requests: why a queued request waits (the session's own cases are in
// session-api.test.ts)

const waitingOf = async (id: number) =>
  (await get('/api/requests')).body.requests.find((r: { id: number }) => r.id === id).waiting;

test('spec scenario: with no agent, a queued request says so and a finished one says nothing', async () => {
  await post('/api/requests', { kind: 'propose', text: 'one' });
  await post('/api/requests', { kind: 'propose', text: 'two' });
  await post('/api/requests/1/cancel');
  expect(await waitingOf(2)).toEqual({ reason: 'no-agent' });
  expect(await waitingOf(1)).toBeUndefined();
  // Never written to the file.
  expect(readRequest(root, 2)).not.toHaveProperty('waiting');
});

test('a request taken by a waiting agent is named by the ones behind it', async () => {
  createRequest(root, { kind: 'propose', change: null, text: 'one' });
  createRequest(root, { kind: 'verify', change: 'add-login', text: '' });
  claimRequest(root, 1);
  expect(await waitingOf(2)).toEqual({ reason: 'no-lane', requests: [1] });
  expect(await waitingOf(1)).toBeUndefined();
  // The one it waits for is about no change, and is still named in the change's own list.
  const { body } = await get('/api/requests?change=add-login');
  expect(body.requests).toMatchObject([{ id: 2, waiting: { requests: [1] } }]);
});

test('a request that is about to be delivered has no waiting reason', async () => {
  createRequest(root, { kind: 'propose', change: null, text: 'one' });
  connect();
  expect(await waitingOf(1)).toBeUndefined();
  rmSync(join(home, '.stargaze'), { recursive: true });
  expect(await waitingOf(1)).toEqual({ reason: 'no-agent' });
  writeFileSync(waitingMarker(root, process.pid), JSON.stringify({ pid: process.pid }));
  expect(await waitingOf(1)).toBeUndefined();
});

// refuse-duplicate-implement (the running case is in session-api.test.ts)

const implement = (change: string, extra: Record<string, unknown> = {}) =>
  post('/api/requests', { kind: 'implement', change, ...extra });
const states = () => readRequests(root).map((request) => request.state);

test('spec scenario: a second implement request for the change is refused and names the first', async () => {
  await approve('add-login');
  expect((await implement('add-login')).status).toBe(201);
  const { status, body } = await implement('add-login', { section: '2. Server' });
  expect(status).toBe(409);
  expect(body).toMatchObject({ existing: 1, replaceable: true });
  expect(body.error).toContain('#1');
  expect(states()).toEqual(['queued']);
  // Another change, or another kind for the same change, is not a duplicate.
  await approve('add-export');
  expect((await implement('add-export')).status).toBe(201);
  expect((await post('/api/requests', { kind: 'verify', change: 'add-login' })).status).toBe(201);
});

test('spec scenario: a duplicate is refused before the gate, and no skip is recorded', async () => {
  await implement('add-export', { continueAnyway: { reason: 'first' } });
  const { body } = await implement('add-export', { continueAnyway: { reason: 'second' } });
  expect(body).toMatchObject({ existing: 1 });
  expect(body).not.toHaveProperty('gate');
  expect(skipRecords('add-export')).toHaveLength(1);
});

test('spec scenario: a request sent to a terminal session does not block a new one', async () => {
  await approve('add-login');
  connect();
  expect((await implement('add-login')).body.state).toBe('sent');
  expect((await implement('add-login')).status).toBe(201);
});

test('spec scenario: the agent of a taken request is gone: cancel it, then implement again', async () => {
  await approve('add-login');
  await implement('add-login');
  claimRequest(root, 1);
  const refused = await implement('add-login', { replace: 1 });
  expect(refused.status).toBe(409);
  expect(refused.body).toMatchObject({ existing: 1, replaceable: false });
  expect(states()).toEqual(['taken']);
  expect((await post('/api/requests/1/cancel')).body.state).toBe('cancelled');
  expect((await implement('add-login')).status).toBe(201);
});

test('spec scenario: replace cancels the queued request and creates the new one', async () => {
  await approve('add-login');
  await implement('add-login');
  const { status, body } = await implement('add-login', { section: '2. Server', replace: 1 });
  expect(status).toBe(201);
  expect(body).toMatchObject({ id: 2, state: 'queued', options: { section: '2. Server' } });
  expect(states()).toEqual(['cancelled', 'queued']);
});

test('replace with another id is refused, and must be an id', async () => {
  await approve('add-login');
  await implement('add-login');
  expect((await implement('add-login', { replace: 99 })).body).toMatchObject({ existing: 1 });
  expect((await implement('add-login', { replace: 'one' })).status).toBe(400);
  expect(states()).toEqual(['queued']);
});

test('spec scenario: when the gate stops the replacement, the queued request stays', async () => {
  await implement('add-export', { continueAnyway: {} });
  const { status, body } = await implement('add-export', { replace: 1 });
  expect(status).toBe(409);
  expect(body).toMatchObject({ gate: 'implement' });
  expect(states()).toEqual(['queued']);
});

// add-work-order: moving queued requests, and the dependency gate

const setPriorities = (text: string) => {
  mkdirSync(join(root, 'openspec', '.stargaze'), { recursive: true });
  writeFileSync(join(root, 'openspec', '.stargaze', 'priorities.yaml'), text);
};

test('a queued request can be moved; one that started says so', async () => {
  for (const text of ['one', 'two']) await post('/api/requests', { kind: 'propose', text });
  expect((await post('/api/requests/2/move', { to: 'top' })).body).toMatchObject({
    id: 2,
    order: 0,
  });
  expect((await post('/api/requests/2/move', { to: 'left' })).status).toBe(400);
  expect((await post('/api/requests/9/move', { to: 'up' })).status).toBe(404);
  claimRequest(root, 1);
  const started = await post('/api/requests/1/move', { to: 'top' });
  expect(started.status).toBe(409);
  expect(started.body.error).toContain('already started');
  expect(readRequest(root, 1)?.order).toBe(1);
});

test('spec scenario: implement is refused until every dependency is archived, with no override', async () => {
  await approve('add-login');
  setPriorities('dependsOn:\n  add-login: [add-export, add-signup, typo]\n');
  const refused = await implement('add-login', { continueAnyway: { reason: 'x' } });
  expect(refused.status).toBe(409);
  expect(refused.body).toMatchObject({
    gate: 'dependencies',
    missing: ['add-export is not archived yet', 'No change is named typo'],
  });
  expect(readRequests(root)).toEqual([]);
  // `add-signup` is archived in the sample project.
  setPriorities('dependsOn:\n  add-login: [add-signup]\n');
  expect((await implement('add-login')).status).toBe(201);
});

test('the dependencies hold with the plan gate off, come before it, and record no skip', async () => {
  setPriorities('dependsOn:\n  add-export: [add-login]\n');
  const consent = { continueAnyway: { reason: 'x' } };
  expect((await implement('add-export', consent)).body.gate).toBe('dependencies');
  expect(skipRecords('add-export')).toEqual([]);
  setImplementGate(false);
  expect((await implement('add-export')).body.gate).toBe('dependencies');
});

test('a priorities file that cannot be read holds implement and says why', async () => {
  await approve('add-login');
  setPriorities('order: [a\n');
  const { status, body } = await implement('add-login');
  expect(status).toBe(409);
  expect(body.missing[0]).toContain('priorities.yaml is not valid YAML');
});

test('spec scenario: planning goes ahead with a warning; other kinds have none', async () => {
  setPriorities('dependsOn:\n  add-login: [add-export]\n');
  const send = async (kind: string, change: string | undefined = 'add-login') =>
    (await post('/api/requests', { kind, ...(change ? { change } : {}), text: 'x' })).body;
  for (const kind of ['explore', 'revise', 'verify'])
    expect(await send(kind)).toMatchObject({
      state: 'queued',
      warnings: ['add-export is not archived yet'],
    });
  expect(await send('other')).not.toHaveProperty('warnings');
  expect(await send('revise', 'add-export')).not.toHaveProperty('warnings');
  // The warning is part of the answer, not of the request file.
  expect(readRequest(root, 1)).not.toHaveProperty('warnings');
});
