import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createRequest } from '../../src/stargaze/requests.js';
import type { NewEntry, SessionEvent } from '../../src/stargaze/session.js';
import { recordSessionUsage, usagePath } from '../../src/stargaze/usage.js';

let root: string;
let emit: (event: SessionEvent) => void;
let errors: unknown[];

const AT = '2026-12-22T10:00:00.000Z';
const USAGE = { input: 12000, output: 1500, cacheRead: 40000, cacheWrite: 300 };
const change = (...path: string[]) => join(root, 'openspec', 'changes', ...path);
const lines = (dir: string) =>
  readFileSync(usagePath(dir), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as unknown);
const turn = (fields: Partial<Extract<NewEntry, { kind: 'turn' }>>) =>
  emit({ type: 'entry', entry: { seq: 1, at: AT, kind: 'turn', outcome: 'done', ...fields } });
const request = (id: string | null) =>
  createRequest(root, { kind: 'other', change: id, text: 'x' }).id;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-usage-'));
  mkdirSync(change('add-login'), { recursive: true });
  errors = [];
  recordSessionUsage(
    root,
    {
      subscribe: (listener) => {
        emit = listener;
        return () => {};
      },
      snapshot: () => ({ agent: 'claude', sessionId: 's1' }) as never,
    },
    (error) => errors.push(error),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('a turn from a request about a change is appended to that change, without money', () => {
  const requestId = request('add-login');
  turn({ requestId, usage: USAGE, cost: 0.14 });
  turn({ requestId, usage: USAGE });
  const line = { at: AT, agent: 'claude', sessionId: 's1', requestId, change: 'add-login' };
  expect(lines(change('add-login'))).toEqual([
    { ...line, ...USAGE },
    { ...line, ...USAGE },
  ]);
  expect(existsSync(usagePath(join(root, 'openspec')))).toBe(false);
});

test('a typed message and a request without a change go to the project file', () => {
  const requestId = request(null);
  turn({ usage: USAGE });
  turn({ requestId, usage: USAGE });
  const line = { at: AT, agent: 'claude', sessionId: 's1', ...USAGE };
  expect(lines(join(root, 'openspec'))).toEqual([line, { ...line, requestId }]);
  expect(existsSync(usagePath(change('add-login')))).toBe(false);
});

test('a turn whose agent reported nothing is recorded without numbers', () => {
  turn({});
  expect(lines(join(root, 'openspec'))).toEqual([
    {
      at: AT,
      agent: 'claude',
      sessionId: 's1',
      input: null,
      output: null,
      cacheRead: null,
      cacheWrite: null,
    },
  ]);
});

test('a turn that archived its change follows it; the active folder does not come back', () => {
  const requestId = request('add-login');
  mkdirSync(change('archive'));
  renameSync(change('add-login'), change('archive', '2026-12-22-add-login'));
  turn({ requestId, usage: USAGE });
  expect(lines(change('archive', '2026-12-22-add-login'))).toHaveLength(1);
  expect(existsSync(change('add-login'))).toBe(false);
});

test('a file that cannot be written is reported and does not throw', () => {
  mkdirSync(usagePath(join(root, 'openspec')), { recursive: true });
  turn({ usage: USAGE });
  expect(errors).toHaveLength(1);
});
