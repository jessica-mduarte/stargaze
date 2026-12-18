import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  type ArtifactFiles,
  contentHash,
  coveredFiles,
  decide,
  openRequest,
  readRounds,
  requestReview,
  reviewsDir,
  scopeState,
} from '../../src/stargaze/reviews.js';

let changeDir: string;
const ARTIFACTS: ArtifactFiles = new Map([
  ['proposal', ['proposal.md']],
  ['specs', ['specs/user-auth/spec.md']],
  ['design', ['design.md']],
  ['tasks', ['tasks.md']],
]);
const CHANGE = { type: 'change' } as const;
const artifact = (id: string) => ({ type: 'artifact', artifact: id }) as const;

const read = (path: string) => {
  try {
    return readFileSync(join(changeDir, path), 'utf8');
  } catch {
    return null;
  }
};
const write = (path: string, content: string) => {
  mkdirSync(join(changeDir, path, '..'), { recursive: true });
  writeFileSync(join(changeDir, path), content);
};
const state = (scope: Parameters<typeof scopeState>[1]) =>
  scopeState(readRounds(changeDir).rounds, scope, ARTIFACTS, read);
const approve = (scope: Parameters<typeof decide>[1]['scope']) =>
  decide(changeDir, { scope, status: 'approved' }, coveredFiles(scope, ARTIFACTS), read);

beforeEach(() => {
  changeDir = mkdtempSync(join(tmpdir(), 'stargaze-reviews-'));
  write('proposal.md', '# Proposal\n\nWhy.\n');
  write('specs/user-auth/spec.md', '## ADDED Requirements\n');
  write('design.md', '# Design\n');
  write('tasks.md', '- [ ] 1.1 Do it\n');
});
afterEach(() => rmSync(changeDir, { recursive: true, force: true }));

test('a change without reviews has no state and no reviews folder', () => {
  expect(state(CHANGE)).toEqual({ state: 'none', round: null, changedFiles: [] });
  expect(readRounds(changeDir)).toEqual({ rounds: [], warnings: [] });
  expect(readdirSync(changeDir)).not.toContain('.stargaze');
});

test('spec scenario: approving the whole change approves every artifact', () => {
  const round = approve(CHANGE);
  expect(round.files.map((file) => file.path)).toEqual([
    'design.md',
    'proposal.md',
    'specs/user-auth/spec.md',
    'tasks.md',
  ]);
  expect(state(CHANGE).state).toBe('approved');
  for (const id of ARTIFACTS.keys()) expect(state(artifact(id)).state).toBe('approved');
});

test('a round written in the same millisecond as an existing one is read after it', () => {
  // An artifact request, then a change approval in the same millisecond: the approval must
  // be the newest round, whatever the random part of the ids. Repeated to cover both orders.
  const now = new Date('2026-12-18T12:00:00.000Z');
  for (let attempt = 0; attempt < 20; attempt++) {
    rmSync(reviewsDir(changeDir), { recursive: true, force: true });
    openRequest(changeDir, artifact('design'), 'agent', now);
    decide(
      changeDir,
      { scope: CHANGE, status: 'approved' },
      coveredFiles(CHANGE, ARTIFACTS),
      read,
      now,
    );
    const rounds = readRounds(changeDir).rounds;
    expect(rounds.map((round) => round.status)).toEqual(['pending', 'approved']);
    expect(state(artifact('design')).state).toBe('approved');
  }
});

test('spec scenario: approving one artifact leaves the others without a decision', () => {
  approve(artifact('proposal'));
  expect(state(artifact('proposal')).state).toBe('approved');
  expect(state(artifact('design')).state).toBe('none');
  expect(state(CHANGE).state).toBe('none');
});

test('a decision is one pretty JSON file with scope, status, comments and snapshots', () => {
  const round = decide(
    changeDir,
    {
      scope: artifact('design'),
      status: 'changes-requested',
      message: '  Use SQLite instead of JSON files  ',
      comments: [
        { file: 'design.md', startLine: 1, endLine: 1, quote: '# Design', text: 'Rename' },
      ],
    },
    ['design.md'],
    read,
    new Date('2026-12-14T10:00:00.000Z'),
  );
  const names = readdirSync(reviewsDir(changeDir));
  expect(names).toEqual([`${round.id}.json`]);
  expect(names[0]).toMatch(/^2026-12-14T10-00-00-000Z-[0-9a-f]{6}\.json$/);
  const raw = readFileSync(join(reviewsDir(changeDir), names[0]!), 'utf8');
  expect(raw.endsWith('\n')).toBe(true);
  expect(JSON.parse(raw)).toEqual({
    id: round.id,
    scope: { type: 'artifact', artifact: 'design' },
    status: 'changes-requested',
    requestedBy: 'user',
    requestedAt: '2026-12-14T10:00:00.000Z',
    decidedAt: '2026-12-14T10:00:00.000Z',
    message: 'Use SQLite instead of JSON files',
    comments: [{ file: 'design.md', startLine: 1, endLine: 1, quote: '# Design', text: 'Rename' }],
    files: [{ path: 'design.md', sha256: contentHash('# Design\n'), content: '# Design\n' }],
  });
  expect(state(artifact('design')).state).toBe('changes-requested');
});

test('spec scenario: an approval goes stale when a covered file is edited', () => {
  approve(CHANGE);
  write('design.md', '# Design\n\nNow with SQLite.\n');
  expect(state(CHANGE)).toMatchObject({ state: 'stale', changedFiles: ['design.md'] });
  expect(state(artifact('design')).state).toBe('stale');
  expect(state(artifact('proposal')).state).toBe('approved');
});

test('an approval goes stale when a covered file is deleted or a new artifact file appears', () => {
  approve(CHANGE);
  rmSync(join(changeDir, 'tasks.md'));
  expect(state(CHANGE)).toMatchObject({ state: 'stale', changedFiles: ['tasks.md'] });
  write('tasks.md', '- [ ] 1.1 Do it\n');
  write('specs/sessions/spec.md', '## ADDED Requirements\n');
  const grown = new Map(ARTIFACTS).set('specs', [
    'specs/sessions/spec.md',
    'specs/user-auth/spec.md',
  ]);
  expect(scopeState(readRounds(changeDir).rounds, CHANGE, grown, read)).toMatchObject({
    state: 'stale',
    changedFiles: ['specs/sessions/spec.md'],
  });
});

test('editing only line endings does not make an approval stale', () => {
  approve(CHANGE);
  write('proposal.md', '# Proposal\r\n\r\nWhy.\r\n');
  write('design.md', '# Design\r');
  expect(state(CHANGE).state).toBe('approved');
  expect(contentHash('a\r\nb')).toBe(contentHash('a\nb'));
});

test('an agent request is reused while pending and decided in place', () => {
  const first = requestReview(changeDir, CHANGE, 'agent', new Date('2026-12-14T09:00:00.000Z'));
  expect(first.created).toBe(true);
  expect(state(CHANGE).state).toBe('pending');
  expect(state(artifact('tasks')).state).toBe('pending');
  const again = requestReview(changeDir, CHANGE);
  expect(again).toEqual({ round: first.round, created: false });

  const decided = approve(CHANGE);
  expect(decided.id).toBe(first.round.id);
  expect(decided.requestedBy).toBe('agent');
  expect(decided.requestedAt).toBe('2026-12-14T09:00:00.000Z');
  expect(readdirSync(reviewsDir(changeDir))).toEqual([`${first.round.id}.json`]);
  expect(requestReview(changeDir, CHANGE).created).toBe(true);
});

test('the newest round decides the state, so a later decision replaces an older one', () => {
  decide(
    changeDir,
    { scope: CHANGE, status: 'changes-requested', message: 'No' },
    [],
    read,
    new Date(1000),
  );
  approve(artifact('design'));
  expect(state(CHANGE).state).toBe('changes-requested');
  expect(state(artifact('design')).state).toBe('approved');
  // A change-scoped decision that snapshotted no file does not speak for an artifact.
  expect(state(artifact('proposal')).state).toBe('none');
});

test('broken review files become warnings and do not hide the others', () => {
  approve(CHANGE);
  writeFileSync(join(reviewsDir(changeDir), 'zz-broken.json'), '{not json');
  writeFileSync(join(reviewsDir(changeDir), 'zz-other.json'), '{"id": 1}');
  const { rounds, warnings } = readRounds(changeDir, 'openspec/changes/add-login');
  expect(rounds).toHaveLength(1);
  expect(warnings.map((warning) => warning.path)).toEqual([
    'openspec/changes/add-login/.stargaze/reviews/zz-broken.json',
    'openspec/changes/add-login/.stargaze/reviews/zz-other.json',
  ]);
});

test('writes leave no temporary files behind', () => {
  approve(CHANGE);
  requestReview(changeDir, artifact('tasks'));
  expect(readdirSync(reviewsDir(changeDir)).every((name) => name.endsWith('.json'))).toBe(true);
});
