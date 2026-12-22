import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  cancelRequest,
  claimRequest,
  createRequest,
  finishRequest,
  markSent,
  moveRequest,
  pruneRequests,
  queuedRequests,
  readRequest,
  readRequests,
  requestScope,
  requestsDir,
  type RequestKind,
  updateRequest,
} from '../../src/stargaze/requests.js';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-requests-'));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const revise = { kind: 'revise' as const, change: 'add-login', text: 'Use SQLite' };

test('no folder is created until the first request', () => {
  expect(readRequests(root)).toEqual([]);
  expect(queuedRequests(root)).toEqual([]);
  expect(existsSync(requestsDir(root))).toBe(false);
});

test('a request is a readable JSON file with increasing ids', () => {
  const first = createRequest(root, revise, new Date('2026-12-17T10:00:00Z'));
  const second = createRequest(root, { kind: 'propose', change: null, text: 'CSV export' });
  expect(first).toMatchObject({ id: 1, kind: 'revise', change: 'add-login', state: 'queued' });
  expect(first.createdAt).toBe('2026-12-17T10:00:00.000Z');
  expect(second.id).toBe(2);
  expect(readdirSync(requestsDir(root)).sort()).toEqual(['1.json', '2.json']);
  expect(readRequest(root, 1)).toEqual(first);
});

test('an id reserved by another writer is skipped', () => {
  createRequest(root, revise);
  // Another process reserved id 2 and has not written it yet.
  writeFileSync(join(requestsDir(root), '2.json'), '');
  expect(createRequest(root, revise).id).toBe(3);
  expect(readRequests(root).map((request) => request.id)).toEqual([1, 3]);
});

test('writes are atomic: no temporary files are left', () => {
  const { id } = createRequest(root, revise);
  markSent(root, id);
  expect(readdirSync(requestsDir(root)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
});

test('two claimers racing for one request: exactly one wins', () => {
  const { id } = createRequest(root, revise);
  const results = [claimRequest(root, id), claimRequest(root, id)];
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(readRequest(root, id)?.state).toBe('taken');
});

test('finishing needs a taken request', () => {
  const { id } = createRequest(root, revise);
  expect(finishRequest(root, id)).toBeNull();
  claimRequest(root, id);
  expect(finishRequest(root, id)?.state).toBe('done');
  expect(existsSync(join(requestsDir(root), `${id}.lock`))).toBe(false);
  expect(finishRequest(root, 99)).toBeNull();
});

test('only queued requests can be cancelled, and they leave the queue', () => {
  const queued = createRequest(root, revise);
  const sent = createRequest(root, revise);
  markSent(root, sent.id);
  expect(cancelRequest(root, queued.id)?.state).toBe('cancelled');
  expect(cancelRequest(root, sent.id)).toBeNull();
  expect(queuedRequests(root)).toEqual([]);
});

test('a taken request can be cancelled, and the agent can no longer finish it', () => {
  const { id } = createRequest(root, revise);
  claimRequest(root, id);
  expect(cancelRequest(root, id)?.state).toBe('cancelled');
  expect(finishRequest(root, id)).toBeNull();
  expect(readRequest(root, id)?.state).toBe('cancelled');
  expect(readdirSync(requestsDir(root))).toEqual([`${id}.json`]);
});

test('finished requests beyond the newest ones are pruned; queued ones are kept', () => {
  const queued = createRequest(root, revise);
  for (let index = 0; index < 8; index++) markSent(root, createRequest(root, revise).id);
  pruneRequests(root, 5);
  const left = readRequests(root);
  expect(left.map((request) => request.id)).toEqual([queued.id, 5, 6, 7, 8, 9]);
  expect(readdirSync(requestsDir(root))).toHaveLength(6);
});

// add-agent-lanes: what each request reserves

test.each<[RequestKind, string[], string[]]>([
  ['propose', [], []],
  ['explore', [], ['change:a']],
  ['revise', [], ['change:a']],
  ['verify', [], ['change:a']],
  ['implement', ['code'], ['code', 'change:a']],
  ['other', ['code'], ['code', 'change:a']],
  ['archive', ['project'], ['project']],
  ['onboard', ['project'], ['project']],
])('a %s request reserves its scope, without and with a change', (kind, alone, withChange) => {
  expect(requestScope(kind, null)).toEqual(alone);
  if (kind !== 'propose') expect(requestScope(kind, 'a')).toEqual(withChange);
  const { id } = createRequest(root, { kind, change: null, text: '' });
  expect(JSON.parse(readFileSync(join(requestsDir(root), `${id}.json`), 'utf8')).scope).toEqual(
    alone,
  );
});

test('a file with no scope, or a bad one, gets it from its kind; the lane is kept', () => {
  const { id } = createRequest(root, { ...revise, kind: 'implement' });
  const path = join(requestsDir(root), `${id}.json`);
  for (const scope of [undefined, 'code', ['everything']]) {
    const old = JSON.parse(readFileSync(path, 'utf8'));
    writeFileSync(path, JSON.stringify({ ...old, scope }));
    expect(readRequest(root, id)?.scope).toEqual(['code', 'change:add-login']);
  }
  markSent(root, id, new Date(), 'lane-2');
  expect(readRequest(root, id)).toMatchObject({ state: 'sent', lane: 'lane-2' });
});

// add-work-order: the queue order

const queue = () => queuedRequests(root).map((request) => request.id);

test('a new request goes last; a file without an order counts as its id', () => {
  for (let index = 0; index < 3; index++) createRequest(root, revise);
  expect(readRequest(root, 2)?.order).toBe(2);
  const old = JSON.parse(readFileSync(join(requestsDir(root), '2.json'), 'utf8'));
  delete old.order;
  writeFileSync(join(requestsDir(root), '2.json'), JSON.stringify(old));
  expect(readRequest(root, 2)?.order).toBe(2);
  expect(queue()).toEqual([1, 2, 3]);
});

test('spec scenario: move up, down and to the top writes only the moved file', () => {
  for (let index = 0; index < 4; index++) createRequest(root, revise);
  const others = () => [1, 2, 3].map((id) => readFileSync(join(requestsDir(root), `${id}.json`)));
  const before = others();
  moveRequest(root, 4, 'top');
  expect(queue()).toEqual([4, 1, 2, 3]);
  expect(readRequest(root, 4)?.order).toBeLessThan(1);
  moveRequest(root, 4, 'down');
  expect(queue()).toEqual([1, 4, 2, 3]);
  moveRequest(root, 4, 'down');
  moveRequest(root, 4, 'down');
  expect(queue()).toEqual([1, 2, 3, 4]);
  moveRequest(root, 4, 'up');
  expect(queue()).toEqual([1, 2, 4, 3]);
  expect(others()).toEqual(before);
});

test('at the ends nothing moves, and a request created after a move still goes last', () => {
  createRequest(root, revise);
  createRequest(root, revise);
  moveRequest(root, 1, 'up');
  moveRequest(root, 2, 'down');
  expect(queue()).toEqual([1, 2]);
  for (let index = 0; index < 5; index++) moveRequest(root, queue()[0]!, 'down');
  expect(queue()).toEqual([2, 1]);
  createRequest(root, revise);
  expect(queue()).toEqual([2, 1, 3]);
});

test('only a queued request can be moved', () => {
  createRequest(root, revise);
  createRequest(root, revise);
  markSent(root, 1);
  expect(moveRequest(root, 1, 'down')).toBeNull();
  expect(moveRequest(root, 99, 'top')).toBeNull();
});

// add-task-delegation

const delegated = {
  kind: 'implement' as const,
  change: 'add-login',
  text: '',
  options: { delegate: { lane: 'lane-1', sections: { '2. Server': 'lane-2' } } },
};

test('a delegated request keeps its choices and part, and no waiting agent can claim it', () => {
  const { id } = createRequest(root, delegated);
  expect(claimRequest(root, id)).toBeNull();
  const part = { lane: 'lane-1', sections: ['1. Setup'], tasks: [], within: ['1.1'] };
  markSent(root, id, new Date(), 'lane-1', part);
  expect(readRequest(root, id)).toMatchObject({ ...delegated, state: 'sent', part });
});

test('a paused request can be cancelled, and is neither in the queue nor moved', () => {
  const { id } = createRequest(root, delegated);
  updateRequest(root, id, { state: 'paused', pause: 'unfinished' });
  expect(queuedRequests(root)).toEqual([]);
  expect(moveRequest(root, id, 'top')).toBeNull();
  expect(cancelRequest(root, id)?.state).toBe('cancelled');
});

test('an unfinished delegated request is never pruned', () => {
  const working = createRequest(root, delegated);
  markSent(root, working.id);
  const paused = createRequest(root, delegated);
  updateRequest(root, paused.id, { state: 'paused' });
  for (let index = 0; index < 4; index++) markSent(root, createRequest(root, revise).id);
  pruneRequests(root, 1);
  expect(readRequests(root).map((request) => request.id)).toEqual([working.id, paused.id, 6]);
});

test('a delegation that was broken by hand is not sent as a normal request', () => {
  const { id } = createRequest(root, delegated);
  const path = join(requestsDir(root), `${id}.json`);
  const file = JSON.parse(readFileSync(path, 'utf8'));
  for (const delegate of [null, 'lane-1', {}, { lane: 'lane-1', tasks: { '1.1': 2 } }]) {
    writeFileSync(path, JSON.stringify({ ...file, options: { delegate } }));
    expect(readRequest(root, id)).toBeNull();
  }
});
