import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { ProjectReader, type Scope } from '../../src/core/project.js';
import { createStargazeServer } from '../../src/server/server.js';
import { scopesForPath, watchProject } from '../../src/server/watcher.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');
const FAST = { settleMs: 100, coalesceMs: 200 };

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** A throwaway copy of the sample project. */
function copySample(): string {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-watch-'));
  cpSync(join(FIXTURES, 'sample'), dir, { recursive: true });
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Resolves with the next batch of scopes, or rejects after `ms`. */
function nextBatch(subscribe: (listener: (scopes: Scope[]) => void) => void, ms = 8000) {
  return new Promise<Scope[]>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no invalidation received')), ms);
    subscribe((scopes) => {
      clearTimeout(timer);
      resolve([...scopes].sort());
    });
  });
}

describe('scope table', () => {
  test.each([
    ['changes/add-login/tasks.md', ['change:add-login']],
    ['changes/add-login/specs/user-auth/spec.md', ['change:add-login']],
    // As relative() returns it: `\` on Windows, `/` elsewhere (where `\` is a name character).
    [join('changes', 'add-login', 'design.md'), ['change:add-login']],
    ['changes/add-login', ['change:add-login']],
    ['changes/archive/2026-11-02-add-signup/tasks.md', ['history']],
    ['changes/archive', ['history']],
    ['specs/identity/sessions/spec.md', ['specs']],
    ['config.yaml', ['*']],
    ['config.yml', ['*']],
    ['schemas/lean/schema.yaml', ['*']],
    ['README.md', []],
    ['changes', []],
  ])('%s → %j', (path, scopes) => {
    expect(scopesForPath(path)).toEqual(scopes);
  });
});

describe('incremental refresh', () => {
  const options = { userDir: NO_USER_DIR };

  test('re-reads only the named change; the others stay the same objects', () => {
    const root = copySample();
    const reader = new ProjectReader(root, options);
    const before = reader.model;
    const tasks = join(root, 'openspec', 'changes', 'add-login', 'tasks.md');
    writeFileSync(tasks, readFileSync(tasks, 'utf8').replace('- [ ] 2.1', '- [x] 2.1'));

    reader.refresh(['change:add-login']);
    const login = reader.model.changes.find((c) => c.id === 'add-login');
    expect(login?.progress.completed).toBe(5);
    expect(reader.model.summary.tasks).toEqual({ completed: 8, total: 19 });
    for (const change of reader.model.changes.filter((c) => c.id !== 'add-login')) {
      expect(change).toBe(before.changes.find((c) => c.id === change.id));
    }
    expect(reader.model.archived).toEqual(before.archived);
    expect(reader.model.archived[0]).toBe(before.archived[0]);
  });

  test('a removed change leaves the list; archiving shows up in history', () => {
    const root = copySample();
    const reader = new ProjectReader(root, options);
    const changes = join(root, 'openspec', 'changes');
    renameSync(join(changes, 'add-profile'), join(changes, 'archive', '2026-12-10-add-profile'));

    reader.refresh(['change:add-profile', 'history']);
    expect(reader.model.changes.map((c) => c.id)).not.toContain('add-profile');
    expect(reader.model.archived[0]?.id).toBe('2026-12-10-add-profile');
    expect(reader.model.summary.archived).toBe(3);
  });

  test('"*" re-reads everything, including the config', () => {
    const root = copySample();
    const reader = new ProjectReader(root, options);
    writeFileSync(join(root, 'openspec', 'config.yaml'), 'schema: spec-driven\nstore: team\n');
    reader.refresh(['*']);
    expect(reader.model.store).toBe('team');
  });
});

describe('watching files', () => {
  test('spec scenario: ticking a task in tasks.md updates the model and invalidates the change', async () => {
    const root = copySample();
    const stargaze = createStargazeServer({
      root,
      webDir: join(root, 'no-web'),
      version: '0',
      userDir: NO_USER_DIR,
      watch: FAST,
    });
    await stargaze.listen(0);
    cleanups.push(() => stargaze.close());
    const others = stargaze.model().changes.filter((c) => c.id !== 'add-login');

    const batch = nextBatch((listener) => stargaze.onInvalidate(listener));
    const tasks = join(root, 'openspec', 'changes', 'add-login', 'tasks.md');
    writeFileSync(tasks, readFileSync(tasks, 'utf8').replace('- [ ] 2.1', '- [x] 2.1'));

    expect(await batch).toEqual(['change:add-login']);
    const login = stargaze.model().changes.find((c) => c.id === 'add-login');
    expect(login?.progress).toEqual({ completed: 5, total: 11, inProgress: 2 });
    for (const change of others) {
      expect(stargaze.model().changes.find((c) => c.id === change.id)).toBe(change);
    }
  });

  test('edits close together arrive as one batch', async () => {
    const root = copySample();
    const batches: Scope[][] = [];
    let notify: ((scopes: Scope[]) => void) | undefined;
    const watcher = watchProject(
      root,
      (scopes) => {
        batches.push(scopes);
        notify?.(scopes);
      },
      FAST,
    );
    cleanups.push(() => watcher.close());
    await watcher.ready;

    const first = nextBatch((listener) => (notify = listener));
    const openspec = join(root, 'openspec');
    writeFileSync(join(openspec, 'changes', 'add-export', 'notes.md'), 'a');
    writeFileSync(join(openspec, 'changes', 'add-search', 'notes.md'), 'b');
    writeFileSync(join(openspec, 'specs', 'user-auth', 'notes.md'), 'c');

    expect(await first).toEqual(['change:add-export', 'change:add-search', 'specs']);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(batches).toHaveLength(1);
  });

  test('files outside the scope table are ignored, and nothing is reported after close', async () => {
    const root = copySample();
    const batches: Scope[][] = [];
    const watcher = watchProject(root, (scopes) => batches.push(scopes), FAST);
    await watcher.ready;

    writeFileSync(join(root, 'openspec', 'README.md'), 'ignored');
    writeFileSync(join(root, 'outside.md'), 'not watched');
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(batches).toEqual([]);

    await watcher.close();
    writeFileSync(join(root, 'openspec', 'changes', 'add-export', 'late.md'), 'late');
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(batches).toEqual([]);
  });
});
