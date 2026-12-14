import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Scope } from '../../src/core/project.js';
import { createStargazeServer, HOST, type StargazeServer } from '../../src/server/server.js';
import { readRounds, requestReview } from '../../src/stargaze/reviews.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let root: string;
let stargaze: StargazeServer;
let base: string;
let events: Scope[][];

const loginDir = () => join(root, 'openspec', 'changes', 'add-login');
const reviewFiles = (dir: string) =>
  existsSync(join(dir, '.stargaze', 'reviews'))
    ? readdirSync(join(dir, '.stargaze', 'reviews'))
    : [];

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-reviews-api-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  stargaze = createStargazeServer({ root, webDir: root, version: '0.0.0', userDir: NO_USER_DIR });
  base = `http://${HOST}:${await stargaze.listen(0)}`;
  events = [];
  stargaze.onInvalidate((scopes) => events.push(scopes));
});

afterEach(async () => {
  await stargaze.close();
  rmSync(root, { recursive: true, force: true });
});

/** A POST as the dashboard page sends it: own Origin and the session token. */
async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: {
      Origin: base,
      'X-Stargaze-Token': stargaze.token,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function get(path: string) {
  const response = await fetch(base + path);
  return { status: response.status, body: await response.json() };
}

test('a change never reviewed has no rounds and every state is none, without writing anything', async () => {
  const { status, body } = await get('/api/changes/add-login/reviews');
  expect(status).toBe(200);
  expect(body.rounds).toEqual([]);
  expect(body.change).toEqual({
    state: 'none',
    roundId: null,
    changedFiles: [],
    files: ['design.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'],
  });
  expect(body.artifacts.specs.files).toEqual(['specs/user-auth/spec.md']);
  expect(Object.keys(body.artifacts)).toEqual(['proposal', 'specs', 'design', 'tasks']);
  expect(existsSync(join(loginDir(), '.stargaze'))).toBe(false);
});

test('spec scenario: approving the whole change records it and approves every artifact', async () => {
  const { status, body } = await post('/api/changes/add-login/reviews/decision', {
    scope: { type: 'change' },
    status: 'approved',
  });
  expect(status).toBe(200);
  expect(body.change.state).toBe('approved');
  for (const summary of Object.values(body.artifacts)) {
    expect(summary).toMatchObject({ state: 'approved' });
  }
  expect(body.rounds[0].files.map((file: { path: string }) => file.path)).toEqual([
    'design.md',
    'proposal.md',
    'specs/user-auth/spec.md',
    'tasks.md',
  ]);
  expect(reviewFiles(loginDir())).toHaveLength(1);
  expect(events).toEqual([['reviews:add-login']]);
});

test('spec scenario: requesting changes with a message records it with the time', async () => {
  const before = Date.now();
  const { status, body } = await post('/api/changes/add-login/reviews/decision', {
    scope: { type: 'artifact', artifact: 'design' },
    status: 'changes-requested',
    message: 'Use SQLite instead of JSON files',
  });
  expect(status).toBe(200);
  const [round] = readRounds(loginDir()).rounds;
  expect(round).toMatchObject({
    status: 'changes-requested',
    scope: { type: 'artifact', artifact: 'design' },
    message: 'Use SQLite instead of JSON files',
  });
  expect(Date.parse(round!.decidedAt!)).toBeGreaterThanOrEqual(before - 1000);
  expect(body.artifacts.design.state).toBe('changes-requested');
  expect(body.artifacts.proposal.state).toBe('none');
});

test('spec scenario: requesting changes with no message and no comments records nothing', async () => {
  for (const message of [undefined, '', '   ']) {
    const { status, body } = await post('/api/changes/add-login/reviews/decision', {
      scope: { type: 'change' },
      status: 'changes-requested',
      ...(message === undefined ? {} : { message }),
    });
    expect(status).toBe(400);
    expect(body.error).toMatch(/message or at least one comment/);
  }
  expect(reviewFiles(loginDir())).toEqual([]);
  expect(events).toEqual([]);
});

test('spec scenario: a comment stores file, line range and quote, and goes into the next decision', async () => {
  const comment = {
    file: 'specs/user-auth/spec.md',
    startLine: 5,
    endLine: 5,
    quote: '### Requirement: Login',
    text: 'add a lockout scenario',
  };
  const added = await post('/api/changes/add-login/reviews/comment', {
    scope: { type: 'change' },
    comment,
  });
  expect(added.status).toBe(200);
  expect(added.body.rounds).toHaveLength(1);
  expect(added.body.rounds[0]).toMatchObject({
    status: 'pending',
    requestedBy: 'user',
    comments: [comment],
  });

  // The pending comment is enough to request changes without a message.
  const decided = await post('/api/changes/add-login/reviews/decision', {
    scope: { type: 'change' },
    status: 'changes-requested',
  });
  expect(decided.status).toBe(200);
  expect(decided.body.rounds).toHaveLength(1);
  expect(decided.body.rounds[0]).toMatchObject({
    status: 'changes-requested',
    comments: [comment],
  });
  expect(events).toEqual([['reviews:add-login'], ['reviews:add-login']]);
});

test('comments sent with a decision are recorded with it', async () => {
  const comment = {
    file: 'design.md',
    startLine: 1,
    endLine: 2,
    quote: '# Design',
    text: 'Shorter',
  };
  const { body } = await post('/api/changes/add-login/reviews/decision', {
    scope: { type: 'change' },
    status: 'changes-requested',
    comments: [comment],
  });
  expect(body.rounds[0].comments).toEqual([comment]);
});

test('an approval of the change shows stale after a plan file is edited', async () => {
  await post('/api/changes/add-login/reviews/decision', {
    scope: { type: 'change' },
    status: 'approved',
  });
  writeFileSync(join(loginDir(), 'design.md'), '# Design\n\nEdited.\n');
  const { body } = await get('/api/changes/add-login/reviews');
  expect(body.change).toMatchObject({ state: 'stale', changedFiles: ['design.md'] });
  expect(body.artifacts.design.state).toBe('stale');
  expect(body.artifacts.proposal.state).toBe('approved');
});

test('invalid requests are refused with 400 and write nothing', async () => {
  const path = '/api/changes/add-login/reviews/decision';
  const cases: unknown[] = [
    'not json',
    [],
    { scope: { type: 'change' }, status: 'pending' },
    { scope: { type: 'everything' }, status: 'approved' },
    { scope: { type: 'artifact', artifact: 'nope' }, status: 'approved' },
    { scope: { type: 'change' }, status: 'approved', message: 42 },
    { scope: { type: 'change' }, status: 'approved', message: 'x'.repeat(10_001) },
    { scope: { type: 'change' }, status: 'approved', comments: {} },
    {
      scope: { type: 'change' },
      status: 'approved',
      comments: [{ file: '../../config.yaml', startLine: 1, endLine: 1, quote: '', text: 'x' }],
    },
    {
      scope: { type: 'change' },
      status: 'approved',
      comments: [{ file: 'design.md', startLine: 3, endLine: 2, quote: '', text: 'x' }],
    },
    {
      scope: { type: 'change' },
      status: 'approved',
      comments: [{ file: 'design.md', startLine: 1, endLine: 1, quote: '', text: '  ' }],
    },
  ];
  for (const body of cases) {
    const response = await post(path, body);
    expect([body, response.status]).toEqual([body, 400]);
  }
  expect(
    (await post('/api/changes/add-login/reviews/comment', { scope: { type: 'change' } })).status,
  ).toBe(400);
  expect(reviewFiles(loginDir())).toEqual([]);
});

test('an oversized body is refused with 413', async () => {
  const response = await post('/api/changes/add-login/reviews/decision', {
    scope: { type: 'change' },
    status: 'approved',
    message: 'x'.repeat(300 * 1024),
  });
  expect(response.status).toBe(413);
  expect(reviewFiles(loginDir())).toEqual([]);
});

test('an unknown change is 404', async () => {
  expect((await get('/api/changes/no-such/reviews')).status).toBe(404);
  const response = await post('/api/changes/no-such/reviews/decision', {
    scope: { type: 'change' },
    status: 'approved',
  });
  expect(response.status).toBe(404);
});

test('spec scenario: a POST without the session token or from another origin is 403 and writes nothing', async () => {
  const body = { scope: { type: 'change' }, status: 'approved' };
  const noToken = await fetch(`${base}/api/changes/add-login/reviews/decision`, {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  expect(noToken.status).toBe(403);
  const foreign = await post('/api/changes/add-login/reviews/decision', body, {
    Origin: 'http://evil.example',
  });
  expect(foreign.status).toBe(403);
  const comment = await fetch(`${base}/api/changes/add-login/reviews/comment`, {
    method: 'POST',
    headers: { Origin: base },
    body: '{}',
  });
  expect(comment.status).toBe(403);
  expect(reviewFiles(loginDir())).toEqual([]);
});

test('archived changes: reviews can be read, and decisions and comments are refused', async () => {
  const archived = join(root, 'openspec', 'changes', 'archive', '2026-11-02-add-signup');
  const read = await get('/api/history/2026-11-02-add-signup/reviews');
  expect(read.status).toBe(200);
  // The fixture's archive kept its two rounds: changes requested, then approved.
  expect(read.body.rounds.map((round: { status: string }) => round.status)).toEqual([
    'changes-requested',
    'approved',
  ]);
  expect(read.body.change.state).toBe('approved');
  const before = reviewFiles(archived);
  for (const action of ['decision', 'comment']) {
    const response = await post(`/api/history/2026-11-02-add-signup/reviews/${action}`, {
      scope: { type: 'change' },
      status: 'approved',
    });
    expect(response).toEqual({ status: 409, body: { error: 'Archived changes are read-only' } });
  }
  // The archived id is not an active change either.
  expect((await get('/api/changes/2026-11-02-add-signup/reviews')).status).toBe(404);
  expect(reviewFiles(archived)).toEqual(before);
});

test('the change list carries each change review state: none, pending, approved, stale, changes requested', async () => {
  const states = async () => {
    const { body } = await get('/api/project');
    return Object.fromEntries(
      body.changes.map((change: { id: string; review: string }) => [change.id, change.review]),
    );
  };
  expect(Object.values(await states()).every((state) => state === 'none')).toBe(true);

  await post('/api/changes/add-login/reviews/comment', {
    scope: { type: 'change' },
    comment: { file: 'design.md', startLine: 1, endLine: 1, quote: '', text: 'Hm' },
  });
  expect((await states())['add-login']).toBe('pending');

  await post('/api/changes/add-login/reviews/decision', {
    scope: { type: 'change' },
    status: 'approved',
  });
  await post('/api/changes/add-search/reviews/decision', {
    scope: { type: 'change' },
    status: 'changes-requested',
    message: 'No',
  });
  expect(await states()).toMatchObject({
    'add-login': 'approved',
    'add-search': 'changes-requested',
    'add-export': 'none',
  });

  writeFileSync(join(loginDir(), 'proposal.md'), '# Proposal\n\nEdited after approval.\n');
  expect((await states())['add-login']).toBe('stale');
  // Artifact-only reviews do not give the whole change a state.
  await post('/api/changes/add-export/reviews/decision', {
    scope: { type: 'artifact', artifact: 'proposal' },
    status: 'approved',
  });
  expect((await states())['add-export']).toBe('none');
});

test('the change list names the newest open agent request, not the user own pending comments', async () => {
  const request = async () => {
    const { body } = await get('/api/project');
    return body.changes.find((change: { id: string }) => change.id === 'add-login').reviewRequest;
  };
  expect(await request()).toBeNull();
  await post('/api/changes/add-login/reviews/comment', {
    scope: { type: 'change' },
    comment: { file: 'design.md', startLine: 1, endLine: 1, quote: '', text: 'Hm' },
  });
  expect(await request()).toBeNull();
  const { round } = requestReview(loginDir(), { type: 'artifact', artifact: 'design' });
  expect(await request()).toBe(round.id);
  await post('/api/changes/add-login/reviews/decision', {
    scope: { type: 'artifact', artifact: 'design' },
    status: 'approved',
  });
  expect(await request()).toBeNull();
});
