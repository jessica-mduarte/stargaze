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
