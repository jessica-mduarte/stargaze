// Placeholder until the reader exists (tasks 2.x): checks that each fixture
// project is where the tests expect it and has the expected shape.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const FIXTURES = join(import.meta.dirname, 'fixtures');

function dirs(path: string): string[] {
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

describe.each(['empty', 'sample', 'store', 'broken-config'])('fixture %s', (name) => {
  test('is an OpenSpec root with a config', () => {
    expect(existsSync(join(FIXTURES, name, 'openspec', 'config.yaml'))).toBe(true);
  });
});

test('empty has no changes and no specs', () => {
  const root = join(FIXTURES, 'empty', 'openspec');
  expect(dirs(join(root, 'changes'))).toEqual(['archive']);
  expect(dirs(join(root, 'changes', 'archive'))).toEqual([]);
  expect(dirs(join(root, 'specs'))).toEqual([]);
});

test('sample has every planned case', () => {
  const changes = join(FIXTURES, 'sample', 'openspec', 'changes');
  expect(dirs(changes)).toEqual([
    'add-export',
    'add-login',
    'add-profile',
    'add-proposal-only',
    'add-search',
    'archive',
    'broken-metadata',
    'lean-change',
    'no-metadata',
    'refactor-internals',
    'unknown-schema',
  ]);
  expect(dirs(join(changes, 'archive'))).toEqual(['2026-11-02-add-signup', 'old-experiment']);
  expect(
    existsSync(join(FIXTURES, 'sample', 'openspec', 'specs', 'identity', 'sessions', 'spec.md')),
  ).toBe(true);
  expect(existsSync(join(FIXTURES, 'sample', 'openspec', 'schemas', 'lean', 'schema.yaml'))).toBe(
    true,
  );
});
