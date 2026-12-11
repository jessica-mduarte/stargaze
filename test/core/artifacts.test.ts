import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { computeArtifactStatus, isSpecsArtifact } from '../../src/core/artifacts.js';
import { resolveChangeSchema } from '../../src/core/change-schema.js';
import { discoverChanges } from '../../src/core/changes.js';
import { BUILTIN_SCHEMAS, type SchemaDefinition } from '../../src/core/schema.js';

const SAMPLE = join(import.meta.dirname, '..', 'fixtures', 'sample');
const NO_USER_DIR = join(import.meta.dirname, '..', 'fixtures', 'empty', 'openspec', 'specs');
const SPEC_DRIVEN = BUILTIN_SCHEMAS['spec-driven'] as SchemaDefinition;

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Status of a fixture change as `id:status[:missing,...]` strings, resolved like the dashboard will. */
function statusOf(id: string): string[] {
  const change = discoverChanges(SAMPLE).active.find((c) => c.id === id);
  if (!change) throw new Error(`fixture change ${id} not found`);
  const resolved = resolveChangeSchema(change, SAMPLE, 'spec-driven', { userDir: NO_USER_DIR });
  if (!resolved.schema) throw new Error(`fixture change ${id} has no schema`);
  const { artifacts } = computeArtifactStatus(
    resolved.schema,
    change.dir,
    change.path,
    resolved.metadata.skipSpecs ?? false,
  );
  return artifacts.map((a) =>
    a.missing.length ? `${a.id}:${a.status}:${a.missing.join(',')}` : `${a.id}:${a.status}`,
  );
}

// Expected values are what `openspec status --change <id> --json` (OpenSpec 2.3.0) reports.
describe('artifact status of fixture changes matches OpenSpec', () => {
  test('proposal only: specs and design ready, tasks blocked by both', () => {
    expect(statusOf('add-proposal-only')).toEqual([
      'proposal:done',
      'specs:ready',
      'design:ready',
      'tasks:blocked:specs,design',
    ]);
  });

  test('proposal and specs: tasks blocked by design only', () => {
    expect(statusOf('add-search')).toEqual([
      'proposal:done',
      'specs:done',
      'design:ready',
      'tasks:blocked:design',
    ]);
  });

  test('every artifact written: all done', () => {
    expect(statusOf('add-login')).toEqual([
      'proposal:done',
      'specs:done',
      'design:done',
      'tasks:done',
    ]);
  });

  test('skip_specs: specs skipped and not blocking tasks', () => {
    expect(statusOf('refactor-internals')).toEqual([
      'proposal:done',
      'specs:skipped',
      'design:done',
      'tasks:done',
    ]);
  });

  test('custom schema uses its own artifacts', () => {
    expect(statusOf('lean-change')).toEqual(['proposal:done', 'tasks:done']);
  });
});

describe('edge cases', () => {
  function change(...files: string[]): string {
    const dir = mkdtempSync(join(tmpdir(), 'stargaze-artifacts-'));
    temps.push(dir);
    for (const file of files) {
      mkdirSync(join(dir, file, '..'), { recursive: true });
      writeFileSync(join(dir, file), 'x');
    }
    return dir;
  }

  test('an empty change: proposal ready, everything else blocked', () => {
    const { artifacts } = computeArtifactStatus(SPEC_DRIVEN, change(), 'c', false);
    expect(artifacts.map((a) => [a.id, a.status, a.missing])).toEqual([
      ['proposal', 'ready', []],
      ['specs', 'blocked', ['proposal']],
      ['design', 'blocked', ['proposal']],
      ['tasks', 'blocked', ['specs', 'design']],
    ]);
  });

  test('skip_specs with spec files present: specs is done, not skipped', () => {
    const dir = change('proposal.md', 'specs/a/spec.md');
    const { artifacts } = computeArtifactStatus(SPEC_DRIVEN, dir, 'c', true);
    expect(artifacts.find((a) => a.id === 'specs')?.status).toBe('done');
  });

  test('a skipped artifact never blocks its dependents', () => {
    const dir = change('proposal.md', 'design.md');
    const { artifacts } = computeArtifactStatus(SPEC_DRIVEN, dir, 'c', true);
    expect(artifacts.find((a) => a.id === 'tasks')?.status).toBe('ready');
  });

  test('an unsupported pattern gives a warning and counts as not done', () => {
    const schema: SchemaDefinition = {
      name: 'x',
      artifacts: [{ id: 'notes', generates: 'notes/*.{md,txt}', requires: [] }],
    };
    const result = computeArtifactStatus(schema, change('notes/a.md'), 'openspec/changes/c', false);
    expect(result.artifacts[0]?.status).toBe('ready');
    expect(result.warnings[0]?.message).toContain('does not support yet');
  });

  test('isSpecsArtifact follows OpenSpec', () => {
    expect(isSpecsArtifact('specs/**/*.md')).toBe(true);
    expect(isSpecsArtifact('./specs/x.md')).toBe(true);
    expect(isSpecsArtifact('specs.md')).toBe(false);
    expect(isSpecsArtifact('docs/specs/x.md')).toBe(false);
  });
});
