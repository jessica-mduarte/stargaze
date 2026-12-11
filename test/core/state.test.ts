import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { computeArtifactStatus, type ArtifactStatus } from '../../src/core/artifacts.js';
import { resolveChangeSchema } from '../../src/core/change-schema.js';
import { discoverChanges } from '../../src/core/changes.js';
import { BUILTIN_SCHEMAS, type SchemaDefinition } from '../../src/core/schema.js';
import { deriveChangeState, implementationGate } from '../../src/core/state.js';
import { readChangeTasks } from '../../src/core/tasks.js';

const SAMPLE = join(import.meta.dirname, '..', 'fixtures', 'sample');
const NO_USER_DIR = join(import.meta.dirname, '..', 'fixtures', 'empty', 'openspec', 'specs');
const SPEC_DRIVEN = BUILTIN_SCHEMAS['spec-driven'] as SchemaDefinition;

function artifacts(tasksStatus: ArtifactStatus['status']): ArtifactStatus[] {
  return SPEC_DRIVEN.artifacts.map((a) => ({
    id: a.id,
    generates: a.generates,
    status: a.id === 'tasks' ? tasksStatus : 'done',
    requires: a.requires,
    missing: [],
  }));
}

describe('deriveChangeState', () => {
  test('planning while the tasks artifact is not done', () => {
    expect(deriveChangeState(SPEC_DRIVEN, artifacts('blocked'), { completed: 0, total: 0 })).toBe(
      'planning',
    );
    expect(deriveChangeState(SPEC_DRIVEN, artifacts('ready'), { completed: 0, total: 0 })).toBe(
      'planning',
    );
  });

  test('ready when tasks exist and none is complete', () => {
    expect(deriveChangeState(SPEC_DRIVEN, artifacts('done'), { completed: 0, total: 5 })).toBe(
      'ready',
    );
  });

  test('ready when the tasks file has no checkbox yet', () => {
    expect(deriveChangeState(SPEC_DRIVEN, artifacts('done'), { completed: 0, total: 0 })).toBe(
      'ready',
    );
  });

  test('in progress when some tasks are complete', () => {
    expect(deriveChangeState(SPEC_DRIVEN, artifacts('done'), { completed: 2, total: 5 })).toBe(
      'in-progress',
    );
  });

  test('spec scenario: in progress when a task is marked [~] and none is complete', () => {
    expect(
      deriveChangeState(SPEC_DRIVEN, artifacts('done'), { completed: 0, total: 5, inProgress: 1 }),
    ).toBe('in-progress');
  });

  test('spec scenario: complete when every task is checked', () => {
    expect(deriveChangeState(SPEC_DRIVEN, artifacts('done'), { completed: 5, total: 5 })).toBe(
      'complete',
    );
  });

  test('a skipped gate artifact counts as done', () => {
    expect(deriveChangeState(SPEC_DRIVEN, artifacts('skipped'), { completed: 0, total: 1 })).toBe(
      'ready',
    );
  });

  test('unknown schema: state comes from the task counts', () => {
    expect(deriveChangeState(null, [], { completed: 0, total: 0 })).toBe('planning');
    expect(deriveChangeState(null, [], { completed: 0, total: 3 })).toBe('ready');
    expect(deriveChangeState(null, [], { completed: 1, total: 3 })).toBe('in-progress');
    expect(deriveChangeState(null, [], { completed: 3, total: 3 })).toBe('complete');
  });
});

describe('implementationGate', () => {
  test('uses apply.requires', () => {
    expect(implementationGate(SPEC_DRIVEN)).toEqual(['tasks']);
  });
  test('without apply, an artifact named tasks, else every artifact', () => {
    const base = { name: 'x', artifacts: [{ id: 'a', generates: 'a.md', requires: [] }] };
    expect(implementationGate(base)).toEqual(['a']);
    expect(
      implementationGate({
        ...base,
        artifacts: [...base.artifacts, { id: 'tasks', generates: 't.md', requires: [] }],
      }),
    ).toEqual(['tasks']);
  });
});

test('state of every sample change', () => {
  const states = Object.fromEntries(
    discoverChanges(SAMPLE).active.map((change) => {
      const resolved = resolveChangeSchema(change, SAMPLE, 'spec-driven', { userDir: NO_USER_DIR });
      const status = resolved.schema
        ? computeArtifactStatus(
            resolved.schema,
            change.dir,
            change.path,
            resolved.metadata.skipSpecs ?? false,
          ).artifacts
        : [];
      const tasks = readChangeTasks(resolved.schema, change.dir, change.path);
      return [change.id, deriveChangeState(resolved.schema, status, tasks)];
    }),
  );
  expect(states).toEqual({
    'add-export': 'ready',
    'add-login': 'in-progress',
    'add-profile': 'complete',
    'add-proposal-only': 'planning',
    'add-search': 'planning',
    'broken-metadata': 'planning',
    'lean-change': 'ready',
    'no-metadata': 'planning',
    'refactor-internals': 'in-progress',
    'unknown-schema': 'planning',
  });
});
