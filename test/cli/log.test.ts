import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { logCommand, MAX_NOTE } from '../../src/cli/log.js';
import { readLog } from '../../src/stargaze/logs.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

let root: string;
let out: string;
let err: string;

const loginDir = () => join(root, 'openspec', 'changes', 'add-login');
// Agents run it from anywhere inside the project.
const run = (args: string[], cwd = join(root, 'openspec', 'changes')) =>
  logCommand(args, {
    cwd,
    out: (text) => (out += text),
    err: (text) => (err += text),
    userDir: NO_USER_DIR,
    now: () => new Date('2026-12-14T12:00:00.000Z'),
  });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-log-cli-'));
  cpSync(join(FIXTURES, 'sample'), root, { recursive: true });
  out = '';
  err = '';
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('spec scenario: an agent adds a note to a task and the command prints one line', () => {
  const tasks = readFileSync(join(loginDir(), 'tasks.md'), 'utf8');
  const task = /- \[.\] (\d+\.\d+) (.+)/.exec(tasks)!;
  expect(run(['add-login', task[1]!, 'Used bcrypt; rate limit TBD'])).toBe(0);
  expect(out).toBe(`add-login: note added to ${task[1]}\n`);
  expect(out.split('\n').filter(Boolean)).toHaveLength(1);
  expect(err).toBe('');
  expect(readLog(loginDir()).entries).toEqual([
    {
      v: 1,
      type: 'note',
      source: 'agent',
      taskId: task[1],
      taskText: task[2]!.trim(),
      section: expect.any(String),
      at: '2026-12-14T12:00:00.000Z',
      note: 'Used bcrypt; rate limit TBD',
    },
  ]);
});

test('an unquoted note and line breaks become one line; long notes are cut', () => {
  const id = /- \[.\] (\d+\.\d+)/.exec(readFileSync(join(loginDir(), 'tasks.md'), 'utf8'))![1]!;
  expect(run(['add-login', id, 'two', 'words\nand', 'a  break'])).toBe(0);
  expect(run(['add-login', id, 'x'.repeat(MAX_NOTE + 50)])).toBe(0);
  const notes = readLog(loginDir()).entries.map((entry) => entry.note);
  expect(notes[0]).toBe('two words and a break');
  expect(notes[1]).toHaveLength(MAX_NOTE);
  expect(notes[1]!.endsWith('…')).toBe(true);
});

test('a task without a number is found by its text', () => {
  const file = join(loginDir(), 'tasks.md');
  writeFileSync(file, readFileSync(file, 'utf8') + '\n- [ ] Write the Changelog\n');
  expect(run(['add-login', 'write the  changelog', 'Done in CHANGELOG.md'])).toBe(0);
  expect(out).toBe('add-login: note added to "Write the Changelog"\n');
  expect(readLog(loginDir()).entries[0]).toMatchObject({
    taskId: null,
    taskText: 'Write the Changelog',
  });
});

test('errors print one line, exit 1 and write nothing', () => {
  const cases: [string[], string][] = [
    [['no-such', '1.1', 'note'], 'stargaze: no active change named "no-such".\n'],
    [
      ['add-signup', '1.1', 'note'],
      'stargaze: change "add-signup" is archived; its log is read-only.\n',
    ],
    [['add-login', '9.9', 'note'], 'stargaze: add-login has no task "9.9".\n'],
  ];
  for (const [args, message] of cases) {
    err = '';
    expect(run(args)).toBe(1);
    expect(err).toBe(message);
  }
  for (const args of [['add-login', '1.1'], ['add-login', '1.1', '   '], []]) {
    err = '';
    expect(run(args)).toBe(1);
    expect(err).toMatch(/^Usage: stargaze log/);
  }
  expect(existsSync(join(loginDir(), '.stargaze'))).toBe(false);
  expect(out).toBe('');
});

test('outside a project it says so', () => {
  const empty = mkdtempSync(join(tmpdir(), 'stargaze-log-empty-'));
  try {
    expect(run(['add-login', '1.1', 'note'], empty)).toBe(1);
    expect(err).toContain('no OpenSpec project found here');
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test('--help prints the usage and exits 0', () => {
  expect(run(['--help'])).toBe(0);
  expect(out).toMatch(/^Usage: stargaze log <change> <task> "<note>"/);
});
