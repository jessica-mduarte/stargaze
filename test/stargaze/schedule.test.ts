import { expect, test } from 'vitest';
import { requestScope, type RequestKind } from '../../src/stargaze/requests.js';
import { conflict, type LaneState, schedule } from '../../src/stargaze/schedule.js';

const request = (id: number, kind: RequestKind, change: string | null = null) => ({
  id,
  scope: requestScope(kind, change),
});
const lane = (id: string, requestId?: number): LaneState => ({
  id,
  free: requestId === undefined,
  requestId,
});
const run = (...args: Parameters<typeof schedule>) => Object.fromEntries(schedule(...args));

/** One request per scope: nothing, a change, the code, the code and a change, everything. */
const SCOPES = {
  nothing: request(1, 'propose'),
  folder: request(2, 'explore', 'a'),
  code: request(3, 'other'),
  both: request(4, 'implement', 'a'),
  project: request(5, 'archive', 'a'),
};

test.each<[keyof typeof SCOPES, keyof typeof SCOPES, string | null]>([
  ['nothing', 'nothing', null],
  ['nothing', 'folder', null],
  ['nothing', 'code', null],
  ['nothing', 'both', null],
  ['nothing', 'project', 'project'],
  ['folder', 'folder', 'change:a'],
  ['folder', 'code', null],
  ['folder', 'both', 'change:a'],
  ['folder', 'project', 'project'],
  ['code', 'code', 'code'],
  ['code', 'both', 'code'],
  ['code', 'project', 'project'],
  ['both', 'both', 'code'],
  ['both', 'project', 'project'],
  ['project', 'project', 'project'],
])('%s and %s share %s, either way around', (a, b, shared) => {
  expect(conflict(SCOPES[a], SCOPES[b])).toBe(shared);
  expect(conflict(SCOPES[b], SCOPES[a])).toBe(shared);
});

test('two different changes do not conflict', () => {
  expect(conflict(request(1, 'explore', 'a'), request(2, 'revise', 'b'))).toBeNull();
});

test('spec scenarios: two requests take two lanes, the third waits for them', () => {
  const queue = [request(4, 'explore', 'a'), request(5, 'explore', 'b'), request(6, 'propose')];
  expect(run(queue, [], [lane('x'), lane('y')])).toMatchObject({
    4: { start: 'x' },
    5: { start: 'y' },
    6: { waiting: { reason: 'no-lane' } },
  });
  // Once they run, it names both.
  expect(run([queue[2]!], queue.slice(0, 2), [lane('x', 4), lane('y', 5)])).toEqual({
    6: { waiting: { reason: 'no-lane', requests: [4, 5] } },
  });
});

test('spec scenarios: a question runs beside a code change, another code change does not', () => {
  const running = request(1, 'implement', 'add-login');
  const queue = [request(2, 'implement', 'add-search'), request(3, 'explore', 'add-search')];
  expect(run(queue, [running], [lane('x', 1), lane('y')])).toEqual({
    2: { waiting: { reason: 'code-running', request: 1 } },
    // Behind request 2, which also needs add-search.
    3: { waiting: { reason: 'scope-conflict', request: 2, change: 'add-search' } },
  });
  expect(run([request(3, 'explore', 'add-search')], [running], [lane('x', 1), lane('y')])).toEqual({
    3: { start: 'y' },
  });
});

test('spec scenario: a revise waits for the queued implement of its change, not for another', () => {
  const running = request(1, 'implement', 'add-search');
  const queue = [
    request(2, 'implement', 'add-login'),
    request(3, 'revise', 'add-login'),
    request(4, 'explore', 'add-reports'),
  ];
  expect(run(queue, [running], [lane('x', 1), lane('y')])).toEqual({
    2: { waiting: { reason: 'code-running', request: 1 } },
    3: { waiting: { reason: 'scope-conflict', request: 2, change: 'add-login' } },
    4: { start: 'y' },
  });
});

test('spec scenarios: an archive runs alone and is not overtaken while it waits', () => {
  const question = request(1, 'explore', 'add-search');
  const queue = [request(2, 'archive', 'add-login'), request(3, 'propose')];
  expect(run(queue, [question], [lane('x', 1), lane('y')])).toEqual({
    2: { waiting: { reason: 'scope-conflict', request: 1, change: null } },
    3: { waiting: { reason: 'scope-conflict', request: 2, change: null } },
  });
  expect(run([queue[1]!], [queue[0]!], [lane('x', 2), lane('y')])).toEqual({
    3: { waiting: { reason: 'scope-conflict', request: 2, change: null } },
  });
});

test('a conflict is given even when no lane is free, and a typed message names no request', () => {
  const running = request(1, 'implement', 'a');
  const busy = { id: 'x', free: false, requestId: undefined };
  expect(run([request(2, 'implement', 'b')], [running], [lane('x', 1)])).toEqual({
    2: { waiting: { reason: 'code-running', request: 1 } },
  });
  expect(run([request(2, 'implement', 'b')], [], [busy])).toEqual({
    2: { waiting: { reason: 'no-lane', requests: [] } },
  });
});
