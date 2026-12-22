import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  defaultModel,
  MODELS_FILE,
  readModelDefaults,
  writeModelDefaults,
} from '../../src/stargaze/model-defaults.js';

const OPUS = { agent: 'claude', model: 'opus' } as const;
const SONNET = { agent: 'claude', model: 'sonnet' } as const;

let root: string;
const file = () => join(root, ...MODELS_FILE.split('/'));
const text = () => readFileSync(file(), 'utf8');
const put = (content: string) => {
  mkdirSync(dirname(file()), { recursive: true });
  writeFileSync(file(), content);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stargaze-models-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('a missing file has no defaults, and clearing one writes nothing', () => {
  expect(readModelDefaults(root)).toEqual({});
  expect(writeModelDefaults(root, { coding: null })).toEqual({});
  expect(existsSync(file())).toBe(false);
});

test('one default, then two, each used by its kinds of request', () => {
  writeModelDefaults(root, { planning: OPUS });
  expect(readModelDefaults(root)).toEqual({ planning: OPUS });
  expect(defaultModel(root, 'implement')).toBeUndefined();
  expect(writeModelDefaults(root, { coding: SONNET })).toEqual({ planning: OPUS, coding: SONNET });
  expect(text()).toMatch(/^# The default models/);
  expect(defaultModel(root, 'propose')).toEqual(OPUS);
  expect(defaultModel(root, 'revise')).toEqual(OPUS);
  expect(defaultModel(root, 'implement')).toEqual(SONNET);
  for (const kind of ['explore', 'verify', 'archive', 'other', 'onboard'] as const) {
    expect(defaultModel(root, kind)).toBeUndefined();
  }
});

test("an agent's default model is an agent without a model", () => {
  writeModelDefaults(root, { coding: { agent: 'codex' } });
  expect(text()).not.toContain('model:');
  expect(readModelDefaults(root)).toEqual({ coding: { agent: 'codex' } });
});

test('unknown keys and comments are kept, and a cleared default leaves the other', () => {
  put('# Ours\nreviewing: { agent: claude, model: haiku }\nplanning: { agent: claude }\n');
  writeModelDefaults(root, { coding: SONNET });
  writeModelDefaults(root, { planning: null });
  expect(readModelDefaults(root)).toEqual({ coding: SONNET });
  expect(text()).toContain('# Ours');
  expect(text()).toContain('reviewing: { agent: claude, model: haiku }');
  expect(text()).not.toContain('planning');
});

test('an empty file can be used', () => {
  put('');
  expect(writeModelDefaults(root, { coding: SONNET })).toEqual({ coding: SONNET });
  expect(readModelDefaults(root)).toEqual({ coding: SONNET });
});

test.each([
  ['coding: [', 'is not valid YAML'],
  ['- coding\n', 'must map'],
  ['planning: opus\ncoding: { agent: claude }\n', 'must give "planning"'],
  ['coding: { agent: gemini }\n', 'must give "coding"'],
  ['coding: { agent: claude, model: --help }\n', 'must give "coding"'],
])('an unusable file has no defaults and is not overwritten: %j', (content, problem) => {
  put(content);
  expect(readModelDefaults(root)).toEqual({ problem: expect.stringContaining(problem) });
  expect(writeModelDefaults(root, { coding: SONNET }).problem).toContain(MODELS_FILE);
  expect(text()).toBe(content);
});
