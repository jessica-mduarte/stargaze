import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  DEFAULT_LANE,
  LANES_FILE,
  nextLaneId,
  readLanes,
  writeLanes,
} from '../../src/core/lanes.js';

let root: string;
const file = () => join(root, ...LANES_FILE.split('/'));
const put = (text: string) => {
  mkdirSync(join(file(), '..'), { recursive: true });
  writeFileSync(file(), text);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-lanes-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('no file: one lane with no agent of its own, and reading writes nothing', () => {
  expect(readLanes(root)).toEqual({ defined: false, lanes: [DEFAULT_LANE] });
  expect(existsSync(file())).toBe(false);
});

test('lanes, with and without a model, are written and read back in their order', () => {
  const lanes = [
    { id: 'lane-2', agent: 'opencode' as const },
    { id: 'lane-1', agent: 'claude' as const },
    { id: 'lane-3', agent: 'claude' as const, model: 'claude-opus-5-5' },
  ];
  writeLanes(root, lanes);
  expect(readLanes(root)).toEqual({ defined: true, lanes });
  expect(readFileSync(file(), 'utf8')).toContain('Written by Stargaze');
});

test.each([
  ['lanes: [a\n', 'not valid YAML'],
  ['- a\n', 'at least one lane'],
  ['lanes: []\n', 'at least one lane'],
  ['lanes: [null]\n', 'an id'],
  ['lanes:\n  - agent: claude\n', 'an id'],
  ['lanes:\n  - { id: ../x, agent: claude }\n', 'an id'],
  ['lanes:\n  - { id: a, agent: gemini }\n', 'unknown agent for "a"'],
  ['lanes:\n  - { id: a, agent: claude, model: 5 }\n', 'model for "a"'],
  ['lanes:\n  - { id: a, agent: claude, model: --help }\n', 'model for "a"'],
  ['lanes:\n  - { id: a, agent: claude }\n  - { id: a, agent: codex }\n', 'two lanes named "a"'],
])('a bad file is a problem that names it, with the default lane: %j', (text, problem) => {
  put(text);
  const read = readLanes(root);
  expect(read).toMatchObject({ defined: false, lanes: [DEFAULT_LANE] });
  expect(read).toHaveProperty('problem', expect.stringContaining(LANES_FILE));
  expect(read).toHaveProperty('problem', expect.stringContaining(problem));
});

test('a new lane gets a number above every one in use', () => {
  expect(nextLaneId([])).toBe('lane-1');
  expect(nextLaneId(['lane-3', 'review', 'lane-1'])).toBe('lane-4');
});
