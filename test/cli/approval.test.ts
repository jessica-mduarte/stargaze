import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { approvalCommand, parseDuration } from '../../src/cli/approval.js';
import { decide, readRounds, reviewsDir } from '../../src/stargaze/reviews.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let root: string;
let out: string;
let err: string;

const loginDir = () => join(root, 'openspec', 'changes', 'add-login');
const reviewFiles = () =>
  existsSync(reviewsDir(loginDir())) ? readdirSync(reviewsDir(loginDir())) : [];

/** Runs `stargaze approval …` in `cwd` (default: a subfolder of the project). */
function run(args: string[], cwd = join(root, 'openspec', 'changes')) {
  return approvalCommand(args, {
    cwd,
    out: (text) => (out += text),
    err: (text) => (err += text),
    userDir: NO_USER_DIR,
    pollMs: 50,
  });
}

/** Decides from "the dashboard" once the command has written its request. */
async function decideWhenRequested(decision: Parameters<typeof decide>[1]) {
  while (!readRounds(loginDir()).rounds.some((round) => round.status === 'pending')) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const read = (path: string) => {
    try {
      return readFileSync(join(loginDir(), path), 'utf8');
    } catch {
      return null;
    }
  };
  decide(
    loginDir(),
    decision,
    ['design.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'],
    read,
  );
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-approval-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  out = '';
  err = '';
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('durations', () => {
  expect(parseDuration('90s')).toBe(90_000);
  expect(parseDuration('10m')).toBe(600_000);
  expect(parseDuration('1h')).toBe(3_600_000);
  expect(parseDuration('250ms')).toBe(250);
  expect(parseDuration('30')).toBe(30_000);
  for (const bad of ['', '0', '-5s', '5 minutes', 'soon']) expect(parseDuration(bad)).toBeNull();
});

test('spec scenario: approved while waiting prints one line and exits 0', async () => {
  const waiting = run(['wait', 'add-login', '--timeout', '10s']);
  await decideWhenRequested({ scope: { type: 'change' }, status: 'approved' });
  expect(await waiting).toBe(0);
  expect(out).toBe('add-login: approved\n');
  expect(err).toBe('');
  // The request was decided in place: one file for the whole round, asked by the agent.
  expect(reviewFiles()).toHaveLength(1);
  expect(readRounds(loginDir()).rounds[0]).toMatchObject({
    status: 'approved',
    requestedBy: 'agent',
  });
});

test('spec scenario: changes requested prints the message and each comment, and exits 3', async () => {
  const waiting = run(['wait', 'add-login', '--timeout', '10s']);
  await decideWhenRequested({
    scope: { type: 'change' },
    status: 'changes-requested',
    message: 'Use SQLite instead of JSON files',
    comments: [
      {
        file: 'specs/user-auth/spec.md',
        startLine: 5,
        endLine: 5,
        quote: 'Requirement: Login',
        text: 'add a lockout scenario',
      },
      { file: 'design.md', startLine: 1, endLine: 2, quote: '', text: 'Shorter, please' },
    ],
  });
  expect(await waiting).toBe(3);
  expect(out).toBe(
    [
      'add-login: changes requested',
      'Use SQLite instead of JSON files',
      'openspec/changes/add-login/specs/user-auth/spec.md:5 — "Requirement: Login" — add a lockout scenario',
      'openspec/changes/add-login/design.md:1 — Shorter, please',
      '',
    ].join('\n'),
  );
});

test('spec scenario: a timeout exits 2 and keeps the request; waiting again resumes it without a duplicate', async () => {
  expect(await run(['wait', 'add-login', '--timeout', '300ms'])).toBe(2);
  expect(out).toBe('add-login: still pending; run the same command again to keep waiting.\n');
  expect(reviewFiles()).toHaveLength(1);
  expect(readRounds(loginDir()).rounds[0]!.status).toBe('pending');

  out = '';
  const waiting = run(['wait', 'add-login', '--timeout', '10s']);
  await decideWhenRequested({ scope: { type: 'change' }, status: 'approved' });
  expect(await waiting).toBe(0);
  expect(reviewFiles()).toHaveLength(1);
});

test('spec scenario: an existing approval returns at once and records nothing', async () => {
  const read = (path: string) => readFileSync(join(loginDir(), path), 'utf8');
  decide(
    loginDir(),
    { scope: { type: 'change' }, status: 'approved' },
    ['design.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'],
    read,
  );
  const before = reviewFiles();
  const started = Date.now();
  expect(await run(['wait', 'add-login'])).toBe(0);
  expect(Date.now() - started).toBeLessThan(1000);
  expect(out).toBe('add-login: approved\n');
  expect(reviewFiles()).toEqual(before);
});

test('a stale approval or a changes-requested decision opens a new request', async () => {
  const read = (path: string) => readFileSync(join(loginDir(), path), 'utf8');
  const files = ['design.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'];
  decide(
    loginDir(),
    { scope: { type: 'change' }, status: 'approved' },
    files,
    read,
    new Date(1000),
  );
  writeFileSync(join(loginDir(), 'design.md'), '# Design\n\nRevised.\n');
  expect(await run(['wait', 'add-login', '--timeout', '200ms'])).toBe(2);
  expect(readRounds(loginDir()).rounds.map((round) => round.status)).toEqual([
    'approved',
    'pending',
  ]);

  decide(
    loginDir(),
    { scope: { type: 'change' }, status: 'changes-requested', message: 'No' },
    files,
    read,
  );
  expect(await run(['wait', 'add-login', '--timeout', '200ms'])).toBe(2);
  expect(readRounds(loginDir()).rounds.map((round) => round.status)).toEqual([
    'approved',
    'changes-requested',
    'pending',
  ]);
});

test('an artifact wait is satisfied by an approval of the whole change', async () => {
  const waiting = run(['wait', 'add-login', '--artifact', 'design', '--timeout', '10s']);
  while (reviewFiles().length === 0) await new Promise((resolve) => setTimeout(resolve, 20));
  const read = (path: string) => readFileSync(join(loginDir(), path), 'utf8');
  decide(
    loginDir(),
    { scope: { type: 'change' }, status: 'approved' },
    ['design.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'],
    read,
  );
  expect(await waiting).toBe(0);
  expect(out).toBe('add-login (design): approved\n');
});

test('spec scenario: status prints one line without blocking', async () => {
  expect(await run(['status', 'add-login'])).toBe(0);
  expect(out).toBe('add-login: not reviewed\n');
  await run(['wait', 'add-login', '--timeout', '100ms']);
  out = '';
  expect(await run(['status', 'add-login'])).toBe(0);
  expect(out).toBe('add-login: pending\n');

  const read = (path: string) => readFileSync(join(loginDir(), path), 'utf8');
  decide(
    loginDir(),
    { scope: { type: 'change' }, status: 'approved' },
    ['design.md', 'proposal.md', 'specs/user-auth/spec.md', 'tasks.md'],
    read,
  );
  writeFileSync(join(loginDir(), 'design.md'), '# Design\n\nRevised.\n');
  out = '';
  await run(['status', 'add-login']);
  expect(out).toBe('add-login: stale (changed: design.md)\n');
  out = '';
  await run(['status', 'add-login', '--artifact', 'proposal']);
  expect(out).toBe('add-login (proposal): approved\n');
});

test('spec scenario: an unknown change prints one line, exits 1 and writes nothing', async () => {
  expect(await run(['wait', 'no-such-change'])).toBe(1);
  expect([out, err]).toEqual(['', 'stargaze: no active change named "no-such-change".\n']);
  expect(await run(['status', '2026-11-02-add-signup'])).toBe(1);
  expect(err).toContain('is archived; reviews apply to active changes.');
});

test('usage errors exit 1 without writing', async () => {
  const cases = [
    [],
    ['wait'],
    ['nap', 'add-login'],
    ['wait', 'add-login', 'extra'],
    ['wait', 'add-login', '--timeout', 'soon'],
    ['wait', 'add-login', '--artifact', 'nope'],
    ['wait', 'add-login', '--bogus'],
  ];
  for (const args of cases) {
    err = '';
    expect([args, await run(args)]).toEqual([args, 1]);
    expect(err).not.toBe('');
  }
  // The last case: Node's own message names the option, followed by the usage.
  expect(err).toMatch(/--bogus[\s\S]*Usage: stargaze approval wait/);

  expect(await run(['status', 'add-login'], tmpdir())).toBe(1);
  expect(reviewFiles()).toEqual([]);
  expect(await run(['--help'])).toBe(0);
  expect(out).toContain('Exit codes: 0 approved');
});
