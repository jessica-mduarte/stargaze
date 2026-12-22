import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ProjectReader } from '../../src/core/project.js';
import { findGitProject } from '../../src/stargaze/git-checkpoint.js';
import { LogService } from '../../src/stargaze/log-service.js';
import { readLog } from '../../src/stargaze/logs.js';

/*
 * Integration: real task files read by the real reader, a real git repository, and the
 * log service in between, as the dashboard will run them.
 */

const NO_USER_DIR = join(import.meta.dirname, '..', 'fixtures', 'empty', 'openspec', 'specs');
const CHANGE = join('openspec', 'changes', 'add-login');
const TASKS = [
  '# Tasks',
  '',
  '## 1. Setup',
  '',
  '- [ ] 1.1 Create the project',
  '',
  '## 2. API',
  '',
  '- [ ] 2.1 Add routes',
  '- [ ] 2.2 Add tests',
  '- [ ] 2.3 Document the routes',
  '',
].join('\n');

let root: string;
let reader: ProjectReader;
let service: LogService;
let clock: number;
const errors: unknown[] = [];

const lines = (count: number, prefix = 'line') =>
  Array.from({ length: count }, (_, index) => `${prefix} ${index + 1}`).join('\n') + '\n';

function write(path: string, text: string) {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** Changes the task file the way an agent's editor would, then lets the reader and service see it. */
async function saveTasks(edit: (text: string) => string) {
  const path = join(CHANGE, 'tasks.md');
  write(path, edit(readFileSync(join(root, path), 'utf8')));
  reader.refresh(['change:add-login']);
  await service.update(reader.model.changes);
}

const check = (id: string) => (text: string) => text.replace(`- [ ] ${id} `, `- [x] ${id} `);
const uncheck = (id: string) => (text: string) => text.replace(`- [x] ${id} `, `- [ ] ${id} `);
const log = () => readLog(join(root, CHANGE));

function git(args: string[]) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
}

async function setUp(withGit: boolean) {
  write(join(CHANGE, 'proposal.md'), '# Proposal\n');
  write(join(CHANGE, 'tasks.md'), TASKS);
  write('src/routes.ts', lines(20));
  if (withGit) {
    git(['init', '-q', '-b', 'main']);
    git(['config', 'user.email', 'test@example.com']);
    git(['config', 'user.name', 'Test']);
    git(['config', 'core.autocrlf', 'false']);
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'start']);
  }
  reader = new ProjectReader(root, { userDir: NO_USER_DIR });
  service = new LogService({
    root,
    git: withGit ? await findGitProject(root) : null,
    now: () => new Date(clock++ * 60_000),
    onError: (error) => errors.push(error),
  });
  await service.start(reader.model.changes);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-logsvc-'));
  clock = 1;
  errors.length = 0;
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  expect(errors).toEqual([]);
});

test('starting with no task complete writes nothing', async () => {
  await setUp(true);
  await service.update(reader.model.changes);
  expect(existsSync(join(root, CHANGE, '.stargaze'))).toBe(false);
});

test('spec scenario: tasks completed while no dashboard ran get reconciled entries on the next start', async () => {
  await setUp(true);
  await saveTasks(check('1.1'));
  await service.idle();
  // The dashboard closes; the agent checks two more tasks; the dashboard starts again.
  write(
    join(CHANGE, 'tasks.md'),
    check('2.2')(check('2.1')(readFileSync(join(root, CHANGE, 'tasks.md'), 'utf8'))),
  );
  reader = new ProjectReader(root, { userDir: NO_USER_DIR });
  service = new LogService({
    root,
    git: findGitProject(root),
    now: () => new Date(clock++ * 60_000),
    onError: (error) => errors.push(error),
  });
  await service.start(reader.model.changes);

  const entries = log().entries;
  expect(entries.map((entry) => [entry.type, entry.source, entry.taskId])).toEqual([
    ['task-complete', 'watcher', '1.1'],
    ['reconciled', 'startup', '2.1'],
    ['reconciled', 'startup', '2.2'],
  ]);
  expect(entries[1]).toEqual({
    v: 1,
    type: 'reconciled',
    source: 'startup',
    taskId: '2.1',
    taskText: 'Add routes',
    section: '2. API',
    at: entries[1]!.at,
  });

  // Starting again adds nothing, and completions after the start are logged as usual.
  service = new LogService({
    root,
    git: findGitProject(root),
    onError: (error) => errors.push(error),
  });
  await service.start(reader.model.changes);
  expect(log().entries).toHaveLength(3);
  write('src/docs.ts', lines(1));
  await saveTasks(check('2.3'));
  expect(log().entries[3]).toMatchObject({
    type: 'task-complete',
    taskId: '2.3',
    totals: { files: 1, added: 1, removed: 0 },
  });
});

test('a completion seen while the first checkpoint is still running waits for it', async () => {
  await setUp(true);
  service = new LogService({
    root,
    git: findGitProject(root),
    onError: (error) => errors.push(error),
  });
  void service.start(reader.model.changes);
  write('src/auth.ts', lines(3));
  await saveTasks(check('2.1'));
  // Either the checkpoint saw auth.ts already or it did not; it is never counted twice or lost to an error.
  const [entry] = log().entries;
  expect(entry).toMatchObject({ taskId: '2.1', type: 'task-complete' });
  expect(entry!.noStats).toBeUndefined();
});

test('spec scenario: an agent finishing a task appends one entry with the files changed for it', async () => {
  await setUp(true);
  write('src/routes.ts', lines(20).split('\n').slice(5).join('\n') + lines(40, 'new'));
  write('src/auth.ts', lines(60));
  await saveTasks(check('2.1'));

  const { entries, warnings } = log();
  expect(warnings).toEqual([]);
  expect(entries).toEqual([
    {
      v: 1,
      type: 'task-complete',
      source: 'watcher',
      taskId: '2.1',
      taskText: 'Add routes',
      section: '2. API',
      at: new Date(60_000).toISOString(),
      files: [
        { path: 'src/auth.ts', status: 'added', added: 60, removed: 0 },
        { path: 'src/routes.ts', status: 'modified', added: 40, removed: 5 },
      ],
      totals: { files: 2, added: 100, removed: 5 },
    },
  ]);
  // The next task counts only what changed after the first one.
  write('src/auth.ts', lines(61));
  await saveTasks(check('2.2'));
  expect(log().entries[1]!.files).toEqual([
    { path: 'src/auth.ts', status: 'modified', added: 1, removed: 0 },
  ]);
  // Git shows only the edits and the new log file as unstaged work: nothing was staged.
  expect(
    git(['status', '--porcelain', '--untracked-files=all']).split('\n').filter(Boolean).sort(),
  ).toEqual([
    ' M openspec/changes/add-login/tasks.md',
    ' M src/routes.ts',
    '?? openspec/changes/add-login/.stargaze/log.jsonl',
    '?? src/auth.ts',
  ]);
  expect(git(['log', '--format=%s'])).toBe('start\n');
  expect(git(['stash', 'list'])).toBe('');
});

test('spec scenario: tasks checked in the same save get one entry each, sharing one set of statistics', async () => {
  await setUp(true);
  write('src/tests.ts', lines(12));
  await saveTasks((text) => check('2.3')(check('2.2')(text)));

  const [first, second, ...rest] = log().entries;
  expect(rest).toEqual([]);
  expect(first).toMatchObject({ taskId: '2.2', totals: { files: 1, added: 12, removed: 0 } });
  expect(first!.sharedWith).toBeUndefined();
  expect(second).toMatchObject({ taskId: '2.3', sharedWith: '2.2' });
  expect(second!.files).toBeUndefined();
  expect(second!.at).toBe(first!.at);
});

test('spec scenario: unchecking a task writes nothing; checking it again writes a new entry', async () => {
  await setUp(true);
  await saveTasks(check('2.1'));
  await saveTasks(uncheck('2.1'));
  expect(log().entries.map((entry) => entry.taskId)).toEqual(['2.1']);

  write('src/fix.ts', lines(2));
  await saveTasks(check('2.1'));
  const entries = log().entries;
  expect(entries.map((entry) => entry.taskId)).toEqual(['2.1', '2.1']);
  expect(entries[1]!.files).toEqual([
    { path: 'src/fix.ts', status: 'added', added: 2, removed: 0 },
  ]);
});

test('saves that complete nothing (text edits, new unchecked tasks) write nothing', async () => {
  await setUp(true);
  await saveTasks((text) => text.replace('Add routes', 'Add the routes') + '- [ ] 2.4 Later\n');
  expect(log().entries).toEqual([]);
});

test('a task added already checked to a watched change is logged; a new change is only remembered', async () => {
  await setUp(true);
  await saveTasks((text) => text + '- [x] 2.4 Small fix\n');
  expect(log().entries.map((entry) => entry.taskId)).toEqual(['2.4']);

  write('openspec/changes/add-search/tasks.md', '- [x] 1.1 Done before\n');
  reader.refresh(['change:add-search']);
  await service.update(reader.model.changes);
  expect(readLog(join(root, 'openspec/changes/add-search')).entries).toEqual([]);
});

test('unnumbered tasks are matched by their text', async () => {
  await setUp(true);
  await saveTasks((text) => text + '- [ ] Write the changelog\n');
  await saveTasks((text) => text.replace('- [ ] Write the changelog', '- [x] Write the changelog'));
  expect(log().entries.map((entry) => [entry.taskId, entry.taskText])).toEqual([
    [null, 'Write the changelog'],
  ]);
});

test('without git, entries are still written, marked as having no statistics', async () => {
  await setUp(false);
  write('src/auth.ts', lines(60));
  await saveTasks(check('2.1'));
  expect(log().entries).toEqual([
    expect.objectContaining({ taskId: '2.1', type: 'task-complete', noStats: 'no-git' }),
  ]);
  expect(log().entries[0]!.files).toBeUndefined();
});

test('a task checked just before its change is archived is logged in the archived change', async () => {
  await setUp(false);
  await saveTasks(check('1.1'));
  const saved = saveTasks(check('2.1'));
  // The entry is written after a checkpoint; the change is archived before that.
  const archived = join('openspec', 'changes', 'archive', '2026-12-22-add-login');
  mkdirSync(join(root, archived, '..'), { recursive: true });
  renameSync(join(root, CHANGE), join(root, archived));
  await saved;
  expect(existsSync(join(root, CHANGE))).toBe(false);
  expect(readLog(join(root, archived)).entries.map((entry) => entry.taskId)).toEqual([
    '1.1',
    '2.1',
  ]);
});

test('a task checked just before its change is deleted does not bring the change back', async () => {
  await setUp(false);
  const saved = saveTasks(check('1.1'));
  rmSync(join(root, CHANGE), { recursive: true });
  await saved;
  expect(existsSync(join(root, CHANGE))).toBe(false);
});
