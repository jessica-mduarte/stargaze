import { expect, test } from 'vitest';
import type { ModelChoice } from '../../src/stargaze/model-defaults.js';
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

// add-request-models

const OPUS = { agent: 'claude', model: 'opus' } as const;
const SONNET = { agent: 'claude', model: 'sonnet' } as const;
const on = (choice: ModelChoice, id: string, requestId?: number) => ({
  ...lane(id, requestId),
  runs: choice,
});
const using = (model: ModelChoice, ...args: Parameters<typeof request>) => ({
  ...request(...args),
  model,
});

test('spec scenario: a request with a model starts in the lane that runs it', () => {
  const lanes = [on(OPUS, 'x'), on(SONNET, 'y')];
  expect(run([using(SONNET, 1, 'implement', 'a')], [], lanes)).toEqual({ 1: { start: 'y' } });
});

test('spec scenario: a request for any lane leaves the lane to one behind it that needs it', () => {
  const queue = [request(1, 'explore', 'a'), using(SONNET, 2, 'implement', 'b')];
  expect(run(queue, [], [on(SONNET, 'x'), on(OPUS, 'y')])).toEqual({
    1: { start: 'y' },
    2: { start: 'x' },
  });
  // With no other lane, it takes the one there is.
  expect(run(queue, [], [on(SONNET, 'x')])[1]).toEqual({ start: 'x' });
});

test('a lane is left only as often as it is needed', () => {
  const queue = [
    request(1, 'propose'),
    using(OPUS, 2, 'explore', 'a'),
    using(SONNET, 3, 'explore', 'b'),
  ];
  // Both models are needed once, and Sonnet has a lane to spare.
  expect(run(queue, [], [on(OPUS, 'x'), on(SONNET, 'y'), on(SONNET, 'z')])).toEqual({
    1: { start: 'y' },
    2: { start: 'x' },
    3: { start: 'z' },
  });
});

test('spec scenario: a request that waits for a model does not hold back another', () => {
  const queue = [using(SONNET, 1, 'implement', 'a'), request(2, 'explore', 'b')];
  expect(run(queue, [], [on(OPUS, 'x')])).toEqual({
    1: { waiting: { reason: 'model', ...SONNET, running: false, requests: [] } },
    2: { start: 'x' },
  });
});

test('spec scenarios: a busy lane with the model is named with its request, a missing one is not', () => {
  const working = using(SONNET, 5, 'explore', 'a');
  const queued = using(SONNET, 6, 'explore', 'b');
  expect(run([queued], [working], [on(SONNET, 'x', 5), on(OPUS, 'y')])).toEqual({
    6: { waiting: { reason: 'model', ...SONNET, running: true, requests: [5] } },
  });
  expect(run([queued], [], [on(OPUS, 'y')])).toEqual({
    6: { waiting: { reason: 'model', ...SONNET, running: false, requests: [] } },
  });
  // Still starting: it runs, though no request says so.
  const starting = { ...on(SONNET, 'x'), free: false };
  expect(run([queued], [], [starting])).toMatchObject({
    6: { waiting: { running: true, requests: [] } },
  });
});

test('spec scenario: a conflict is given before a missing model', () => {
  const running = request(5, 'implement', 'a');
  expect(
    run([using(SONNET, 6, 'implement', 'b')], [running], [on(OPUS, 'x', 5), on(OPUS, 'y')]),
  ).toEqual({ 6: { waiting: { reason: 'code-running', request: 5 } } });
});

test("the agent's default matches only a lane started with it, of the same agent", () => {
  const request1 = using({ agent: 'claude' }, 1, 'propose');
  const lanes = [on(OPUS, 'x'), on({ agent: 'codex' }, 'y')];
  expect(run([request1], [], lanes)).toMatchObject({ 1: { waiting: { reason: 'model' } } });
  expect(run([request1], [], [...lanes, on({ agent: 'claude' }, 'z')])).toEqual({
    1: { start: 'z' },
  });
  expect(run([using(OPUS, 1, 'propose')], [], [on({ agent: 'claude' }, 'z')])).toMatchObject({
    1: { waiting: { reason: 'model', running: false } },
  });
});

test('without models, requests take the free lanes in order, whatever those run', () => {
  const queue = [request(1, 'explore', 'a'), request(2, 'explore', 'b'), request(3, 'propose')];
  expect(run(queue, [], [on(OPUS, 'x'), on(SONNET, 'y')])).toMatchObject({
    1: { start: 'x' },
    2: { start: 'y' },
    3: { waiting: { reason: 'no-lane' } },
  });
});

// add-task-delegation

const bound = (to: string, ...args: Parameters<typeof request>) => ({
  ...request(...args),
  lane: to,
});

test('a request bound to a lane starts only there', () => {
  const lanes = [lane('x'), lane('y')];
  expect(run([bound('y', 6, 'implement', 'a')], [], lanes)).toEqual({ 6: { start: 'y' } });
});

test('spec scenarios: a busy, a stopped and a missing lane each give their reason', () => {
  const queue = [bound('y', 6, 'implement', 'a')];
  const question = request(5, 'explore', 'b');
  expect(run(queue, [question], [lane('x'), lane('y', 5)], ['x', 'y'])).toEqual({
    6: { waiting: { reason: 'lane-busy', lane: 'y', requests: [5] } },
  });
  // A typed message, or a session still starting, names no request.
  const typed = { id: 'y', free: false, requestId: undefined };
  expect(run(queue, [], [lane('x'), typed], ['x', 'y'])).toEqual({
    6: { waiting: { reason: 'lane-busy', lane: 'y', requests: [] } },
  });
  expect(run(queue, [], [lane('x')], ['x', 'y'])).toEqual({
    6: { waiting: { reason: 'lane-stopped', lane: 'y' } },
  });
  expect(run(queue, [], [lane('x')], ['x'])).toEqual({
    6: { waiting: { reason: 'lane-missing', lane: 'y' } },
  });
});

test('a conflict is given before the lane, and a bound request that waits is not overtaken', () => {
  const queue = [bound('y', 6, 'implement', 'a'), request(7, 'implement', 'b')];
  expect(run(queue, [request(5, 'other')], [lane('x'), lane('z', 5)], ['x', 'y', 'z'])).toEqual({
    6: { waiting: { reason: 'code-running', request: 5 } },
    7: { waiting: { reason: 'code-running', request: 5 } },
  });
  expect(run(queue, [], [lane('x')], ['x', 'y'])).toMatchObject({
    6: { waiting: { reason: 'lane-stopped' } },
    7: { waiting: { reason: 'code-running', request: 6 } },
  });
});
