import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  orderChanges,
  PRIORITIES_FILE,
  readPriorities,
  resolveDependencies,
  writePriorities,
} from '../../src/core/priorities.js';

let root: string;
const file = () => join(root, ...PRIORITIES_FILE.split('/'));
const put = (text: string) => {
  mkdirSync(join(file(), '..'), { recursive: true });
  writeFileSync(file(), text);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-priorities-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('no file: no order, no dependencies, and reading writes nothing', () => {
  expect(readPriorities(root)).toEqual({ order: [], dependsOn: new Map(), version: '' });
  expect(existsSync(file())).toBe(false);
});

test('a valid file, in the form the design gives', () => {
  put(
    'order: [add-agent-lanes, add-search, add-search]\n' +
      'dependsOn:\n  add-agent-lanes: [add-session-tool-allow]\n  add-search: []\n',
  );
  const read = readPriorities(root);
  expect(read).toMatchObject({ order: ['add-agent-lanes', 'add-search'] });
  expect(read.dependsOn).toEqual(new Map([['add-agent-lanes', ['add-session-tool-allow']]]));
  expect(read.problem).toBeUndefined();
});

test('an empty file, or one with a single key, is valid', () => {
  for (const text of ['', '# nothing yet\n', 'order:\ndependsOn:\n', 'order: []\n']) {
    put(text);
    expect(readPriorities(root)).toMatchObject({ order: [], dependsOn: new Map() });
    expect(readPriorities(root).problem).toBeUndefined();
  }
});

test('a malformed file is a problem that names the file, never an exception', () => {
  for (const text of [
    'order: [a\n',
    '- a\n',
    'order: a\n',
    'order: [1]\n',
    'dependsOn: [a]\n',
    'dependsOn:\n  a: b\n',
  ]) {
    put(text);
    const read = readPriorities(root);
    expect(read.problem, text).toContain(PRIORITIES_FILE);
    expect(read).toMatchObject({ order: [], dependsOn: new Map() });
  }
});

test('what is written reads back, and the version follows the content', () => {
  const dependsOn = new Map([
    ['b', ['a', 'gone']],
    ['c', []],
  ]);
  writePriorities(root, { order: ['b', 'a'], dependsOn });
  const first = readPriorities(root);
  expect(first.order).toEqual(['b', 'a']);
  expect(first.dependsOn).toEqual(new Map([['b', ['a', 'gone']]]));
  expect(readFileSync(file(), 'utf8')).toContain('Written by Stargaze');
  writePriorities(root, { order: ['a', 'b'], dependsOn });
  expect(readPriorities(root).version).not.toBe(first.version);
});

test('spec scenario: a change that is not in the file comes after the ones that are', () => {
  expect(orderChanges(['new', 'a', 'b'], ['b', 'archived', 'a'])).toEqual(['b', 'a', 'new']);
  expect(orderChanges(['new', 'a'], [])).toEqual(['new', 'a']);
});

test('spec scenarios: a dependency is archived, still active, or unknown', () => {
  const project = {
    changes: [{ name: 'add-login' }, { name: 'again' }],
    archived: [{ name: 'add-signup' }, { name: 'again' }],
  };
  expect(resolveDependencies(['add-signup', 'add-login', 'typo', 'again'], project)).toEqual([
    { name: 'add-signup', state: 'archived' },
    { name: 'add-login', state: 'active' },
    { name: 'typo', state: 'unknown' },
    // Archived once, and active again under the same name: not finished.
    { name: 'again', state: 'active' },
  ]);
});
