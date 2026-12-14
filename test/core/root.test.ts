import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { findOpenSpecRoot, isOpenSpecRoot } from '../../src/core/root.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const SAMPLE = join(FIXTURES, 'sample');

const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-root-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('finds the root when started at it', () => {
  expect(findOpenSpecRoot(SAMPLE)).toBe(SAMPLE);
});

test('walks up from a nested folder', () => {
  expect(findOpenSpecRoot(join(SAMPLE, 'openspec', 'changes', 'add-login', 'specs'))).toBe(SAMPLE);
});

test('accepts a file as the start path', () => {
  expect(findOpenSpecRoot(join(SAMPLE, 'openspec', 'changes', 'add-login', 'tasks.md'))).toBe(
    SAMPLE,
  );
});

test('stops at the nearest root, not an outer one', () => {
  const outer = tempDir();
  mkdirSync(join(outer, 'openspec', 'changes'), { recursive: true });
  const inner = join(outer, 'packages', 'app');
  mkdirSync(join(inner, 'openspec', 'specs'), { recursive: true });
  expect(findOpenSpecRoot(join(inner, 'src'))).toBe(inner);
});

test('returns null when no root exists', () => {
  expect(findOpenSpecRoot(tempDir())).toBeNull();
});

test('skips a bare openspec folder and keeps walking up', () => {
  const outer = tempDir();
  mkdirSync(join(outer, 'openspec', 'changes'), { recursive: true });
  const inner = join(outer, 'home');
  mkdirSync(join(inner, 'openspec'), { recursive: true });
  expect(isOpenSpecRoot(inner)).toBe(false);
  expect(findOpenSpecRoot(inner)).toBe(outer);
});

test('a config file alone makes a root, with .yaml or .yml', () => {
  for (const name of ['config.yaml', 'config.yml']) {
    const dir = tempDir();
    mkdirSync(join(dir, 'openspec'));
    writeFileSync(join(dir, 'openspec', name), 'schema: spec-driven\n');
    expect(isOpenSpecRoot(dir)).toBe(true);
  }
});

test('every fixture project is a root', () => {
  for (const name of [
    'empty',
    'sample',
    'store',
    'broken-config',
    'groups',
    'groups-broken',
    'groups-invalid',
  ]) {
    expect(isOpenSpecRoot(join(FIXTURES, name))).toBe(true);
  }
});
