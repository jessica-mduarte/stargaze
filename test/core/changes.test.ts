import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { discoverChanges, parseArchiveFolderName } from '../../src/core/changes.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');

const temps: string[] = [];
function tempProject(): string {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-changes-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('parseArchiveFolderName', () => {
  test('folder with a date prefix', () => {
    expect(parseArchiveFolderName('2026-11-02-add-signup')).toEqual({
      name: 'add-signup',
      archivedOn: '2026-11-02',
    });
  });

  test('folder without a date prefix', () => {
    expect(parseArchiveFolderName('old-experiment')).toEqual({
      name: 'old-experiment',
      archivedOn: null,
    });
  });

  test('a prefix that is not a real date is part of the name', () => {
    expect(parseArchiveFolderName('2026-13-45-odd')).toEqual({
      name: '2026-13-45-odd',
      archivedOn: null,
    });
  });

  test('a name that itself starts with numbers keeps them', () => {
    expect(parseArchiveFolderName('2026-02-28-2fa-login')).toEqual({
      name: '2fa-login',
      archivedOn: '2026-02-28',
    });
  });
});

describe('discoverChanges', () => {
  test('lists active and archived changes of the sample project', () => {
    const root = join(FIXTURES, 'sample');
    const { active, archived, warnings } = discoverChanges(root);

    expect(active.map((c) => c.id)).toEqual([
      'add-export',
      'add-login',
      'add-profile',
      'add-proposal-only',
      'add-search',
      'broken-metadata',
      'lean-change',
      'no-metadata',
      'refactor-internals',
      'unknown-schema',
    ]);
    expect(active.every((c) => !c.archived && c.archivedOn === null && c.name === c.id)).toBe(true);
    expect(active[1]).toEqual({
      id: 'add-login',
      name: 'add-login',
      archived: false,
      archivedOn: null,
      dir: join(root, 'openspec', 'changes', 'add-login'),
      path: 'openspec/changes/add-login',
    });

    expect(archived).toEqual([
      {
        id: '2026-11-02-add-signup',
        name: 'add-signup',
        archived: true,
        archivedOn: '2026-11-02',
        dir: join(root, 'openspec', 'changes', 'archive', '2026-11-02-add-signup'),
        path: 'openspec/changes/archive/2026-11-02-add-signup',
      },
      {
        id: 'old-experiment',
        name: 'old-experiment',
        archived: true,
        archivedOn: null,
        dir: join(root, 'openspec', 'changes', 'archive', 'old-experiment'),
        path: 'openspec/changes/archive/old-experiment',
      },
    ]);
    expect(warnings).toEqual([]);
  });

  test('an empty project has no changes', () => {
    expect(discoverChanges(join(FIXTURES, 'empty'))).toEqual({
      active: [],
      archived: [],
      warnings: [],
    });
  });

  test('missing changes and archive folders are not an error', () => {
    const root = tempProject();
    mkdirSync(join(root, 'openspec', 'specs'), { recursive: true });
    expect(discoverChanges(root)).toEqual({ active: [], archived: [], warnings: [] });
  });

  test('files are ignored and hidden archive folders are skipped, like OpenSpec', () => {
    const root = tempProject();
    const changes = join(root, 'openspec', 'changes');
    mkdirSync(join(changes, 'add-a'), { recursive: true });
    mkdirSync(join(changes, 'archive', '.trash'), { recursive: true });
    mkdirSync(join(changes, 'archive', '2026-01-05-add-b'), { recursive: true });
    writeFileSync(join(changes, 'notes.md'), '# not a change\n');
    writeFileSync(join(changes, 'archive', '.gitkeep'), '');

    const { active, archived } = discoverChanges(root);
    expect(active.map((c) => c.id)).toEqual(['add-a']);
    expect(archived.map((c) => [c.id, c.name, c.archivedOn])).toEqual([
      ['2026-01-05-add-b', 'add-b', '2026-01-05'],
    ]);
  });

  test('an unreadable changes path gives a warning instead of failing', () => {
    const root = tempProject();
    mkdirSync(join(root, 'openspec'));
    writeFileSync(join(root, 'openspec', 'changes'), 'a file where a folder should be');
    const { active, archived, warnings } = discoverChanges(root);
    expect(active).toEqual([]);
    expect(archived).toEqual([]);
    expect(warnings.map((w) => w.path)).toContain('openspec/changes');
  });
});
