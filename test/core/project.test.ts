import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';
import { readProject } from '../../src/core/project.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const SAMPLE = join(FIXTURES, 'sample');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const read = (root: string) => readProject(root, { userDir: NO_USER_DIR });

/** Every entry under `dir` with its kind, size, modification time and content hash. */
function snapshot(dir: string): Record<string, string> {
  const result: Record<string, string> = {};
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      const stats = statSync(path);
      const key = relative(dir, path).split('\\').join('/');
      if (entry.isDirectory()) {
        result[key] = `dir ${stats.mtimeMs}`;
        walk(path);
      } else {
        const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
        result[key] = `file ${stats.size} ${stats.mtimeMs} ${hash}`;
      }
    }
  };
  walk(dir);
  return result;
}

test('spec scenario: reading every fixture project leaves its files unchanged', () => {
  const before = snapshot(FIXTURES);
  for (const project of [
    'sample',
    'empty',
    'store',
    'broken-config',
    'groups',
    'groups-broken',
    'groups-invalid',
  ])
    read(join(FIXTURES, project));
  expect(snapshot(FIXTURES)).toEqual(before);
});

describe('the sample project', () => {
  const model = read(SAMPLE);

  test('summary', () => {
    expect(model.name).toBe('sample');
    expect(model.store).toBeNull();
    expect(model.summary).toEqual({
      activeByState: { planning: 5, ready: 2, 'in-progress': 2, complete: 1 },
      tasks: { completed: 7, total: 19 },
      specs: 2,
      requirements: 6,
      archived: 2,
    });
    expect(model.warnings).toEqual([]);
  });

  test('active changes are sorted by last modification, newest first', () => {
    const times = model.changes.map((change) => change.lastModified);
    expect(times).toEqual([...times].sort().reverse());
    expect(model.changes).toHaveLength(10);
  });

  test('archived changes: newest archive date first, undated last', () => {
    expect(model.archived.map((change) => [change.name, change.archivedOn])).toEqual([
      ['add-signup', '2026-11-02'],
      ['old-experiment', null],
    ]);
    expect(model.archived[0]?.progress).toEqual({ completed: 3, total: 3, inProgress: 0 });
  });

  test('a change brings together schema, artifacts, tasks, sections and deltas', () => {
    const login = model.changes.find((change) => change.id === 'add-login');
    expect(login).toMatchObject({
      state: 'in-progress',
      schema: { name: 'spec-driven', from: 'change', source: 'builtin' },
      progress: { completed: 4, total: 11, inProgress: 2 },
      currentTask: { id: '2.2' },
      warnings: [],
    });
    expect(login?.artifacts.map((a) => `${a.id}:${a.status}`)).toEqual([
      'proposal:done',
      'specs:done',
      'design:done',
      'tasks:done',
    ]);
    expect(login?.sections.map((s) => s.heading)).toEqual(['1. Setup', '2. Server']);
    expect(login?.deltas.map((d) => d.id)).toEqual(['user-auth']);
  });

  test('without an in-progress task, the current task is the first unchecked one', () => {
    const internals = model.changes.find((change) => change.id === 'refactor-internals');
    expect(internals?.currentTask?.done).toBe(false);
    expect(model.changes.find((c) => c.id === 'add-profile')?.currentTask).toBeNull();
  });

  test('specs list the active changes that touch them', () => {
    expect(model.specs.map((spec) => [spec.id, spec.changes])).toEqual([
      ['identity/sessions', []],
      ['user-auth', ['add-login']],
    ]);
  });

  test('warnings stay with the item they are about; other changes are unaffected', () => {
    const withWarnings = model.changes.filter((change) => change.warnings.length > 0);
    expect(withWarnings.map((change) => change.id).sort()).toEqual([
      'broken-metadata',
      'unknown-schema',
    ]);
    const broken = withWarnings.find((change) => change.id === 'broken-metadata');
    expect(broken?.schema.name).toBe('spec-driven');
  });
});

test('a store-backed project is read, with the store reported', () => {
  const model = read(join(FIXTURES, 'store'));
  expect(model.store).toBe('team-plans');
  expect(model.changes.map((change) => change.id)).toEqual(['add-local']);
});

test('an empty project has zero counts', () => {
  expect(read(join(FIXTURES, 'empty')).summary).toEqual({
    activeByState: { planning: 0, ready: 0, 'in-progress': 0, complete: 0 },
    tasks: { completed: 0, total: 0 },
    specs: 0,
    requirements: 0,
    archived: 0,
  });
});

test('a broken config gives a project-level warning and defaults', () => {
  const model = read(join(FIXTURES, 'broken-config'));
  expect(model.warnings).toHaveLength(1);
  expect(model.warnings[0]?.message).toMatch(/^Invalid YAML, using defaults/);
});
