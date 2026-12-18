import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { loadProjectConfig } from '../../src/core/config.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');

const temps: string[] = [];
function projectWithConfig(name: string, text: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-config-'));
  temps.push(dir);
  mkdirSync(join(dir, 'openspec'));
  writeFileSync(join(dir, 'openspec', name), text);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('reads schema from a valid config', () => {
  expect(loadProjectConfig(join(FIXTURES, 'sample'))).toEqual({
    config: { schema: 'spec-driven' },
    path: 'openspec/config.yaml',
    warnings: [],
  });
});

test('reads the store declaration', () => {
  expect(loadProjectConfig(join(FIXTURES, 'store')).config).toEqual({
    schema: 'spec-driven',
    store: 'team-plans',
  });
});

test('broken YAML gives defaults and one warning', () => {
  const result = loadProjectConfig(join(FIXTURES, 'broken-config'));
  expect(result.config).toEqual({});
  expect(result.warnings).toHaveLength(1);
  expect(result.warnings[0]?.path).toBe('openspec/config.yaml');
  expect(result.warnings[0]?.message).toMatch(/^Invalid YAML, using defaults: /);
});

test('a project without a config has defaults and no warning', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-config-'));
  temps.push(dir);
  mkdirSync(join(dir, 'openspec', 'changes'), { recursive: true });
  expect(loadProjectConfig(dir)).toEqual({ config: {}, path: null, warnings: [] });
});

test('reads config.yml when there is no config.yaml', () => {
  const dir = projectWithConfig('config.yml', 'schema: lean\n');
  expect(loadProjectConfig(dir)).toEqual({
    config: { schema: 'lean' },
    path: 'openspec/config.yml',
    warnings: [],
  });
});

test('an empty file is fine', () => {
  expect(loadProjectConfig(projectWithConfig('config.yaml', '')).warnings).toEqual([]);
});

test('a list instead of a mapping gives a warning', () => {
  const result = loadProjectConfig(projectWithConfig('config.yaml', '- a\n- b\n'));
  expect(result.config).toEqual({});
  expect(result.warnings.map((w) => w.message)).toEqual([
    'Expected a YAML mapping, using defaults',
  ]);
});

test('a wrong value type is ignored with a warning, other keys still load', () => {
  const result = loadProjectConfig(projectWithConfig('config.yaml', 'schema: 3\nstore: plans\n'));
  expect(result.config).toEqual({ store: 'plans' });
  expect(result.warnings.map((w) => w.message)).toEqual([
    '"schema" must be a non-empty text value; ignoring it',
  ]);
});

test('unrelated keys such as context and rules are ignored', () => {
  const dir = projectWithConfig(
    'config.yaml',
    'schema: spec-driven\ncontext: |\n  Hello\nrules: {}\n',
  );
  expect(loadProjectConfig(dir)).toMatchObject({ config: { schema: 'spec-driven' }, warnings: [] });
});

// add-project-onboarding 3.1: steering detection

const INIT_CONFIG = `schema: spec-driven

# Project context (optional)
# Add only constraints that should guide OpenSpec artifacts and workflows.
# Example:
#   context: |
#     Designs and tasks must cover Windows, macOS, and Linux
`;

test.each([
  ['the config openspec init writes', INIT_CONFIG, undefined],
  ['a blank context', 'schema: spec-driven\ncontext: |\n  \n', undefined],
  ['a null context', 'schema: spec-driven\ncontext:\n', undefined],
  [
    'a written context',
    'schema: spec-driven\ncontext: |\n  Write artifacts in English.\n  Node 22.\n',
    'Write artifacts in English.\nNode 22.',
  ],
])('steering: %s', (_, text, context) => {
  const loaded = loadProjectConfig(projectWithConfig('config.yaml', text));
  expect(loaded.config.context).toBe(context);
  expect(loaded.warnings).toEqual([]);
});

test('a context that is not text is ignored with a warning', () => {
  const loaded = loadProjectConfig(projectWithConfig('config.yaml', 'context:\n  - a\n'));
  expect(loaded.config.context).toBeUndefined();
  expect(loaded.warnings).toEqual([
    { path: 'openspec/config.yaml', message: '"context" must be text; ignoring it' },
  ]);
});
