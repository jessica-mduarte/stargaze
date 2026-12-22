import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { ProjectReader, type Scope } from '../../src/core/project.js';
import { createStargazeServer, HOST } from '../../src/server/server.js';
import { scopesForPath, watchProject } from '../../src/server/watcher.js';
import { recordSkip } from '../../src/stargaze/gates.js';
import { createRequest } from '../../src/stargaze/requests.js';
import { appendEntries } from '../../src/stargaze/logs.js';
import { decide, requestReview } from '../../src/stargaze/reviews.js';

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
    ['changes/add-login/tasks.md', ['change:add-login', 'groups']],
    ['changes/add-login/specs/user-auth/spec.md', ['change:add-login', 'groups']],
    // As relative() returns it: `\` on Windows, `/` elsewhere (where `\` is a name character).
    [join('changes', 'add-login', 'design.md'), ['change:add-login', 'groups']],
    ['changes/add-login', ['change:add-login', 'groups']],
    ['changes/archive/2026-11-02-add-signup/tasks.md', ['history', 'groups']],
    ['changes/archive', ['history', 'groups']],
    [
      'changes/add-login/.stargaze/reviews/2026-12-14T10-00-00-000Z-abc123.json',
      ['reviews:add-login', 'groups'],
    ],
    ['changes/add-login/.stargaze/reviews', ['reviews:add-login', 'groups']],
    [
      'changes/add-login/.stargaze',
      ['reviews:add-login', 'log:add-login', 'gates:add-login', 'groups'],
    ],
    [
      'changes/add-login/.stargaze/gates/2026-12-21T10-00-00-000Z-implement.json',
      ['gates:add-login'],
    ],
    ['changes/add-login/.stargaze/gates', ['gates:add-login']],
    ['.stargaze/gates.yaml', ['gates']],
    ['.stargaze/lanes.yaml', ['lanes']],
    ['.stargaze/models.yaml', ['models']],
    [
      join('changes', 'add-login', '.stargaze', 'reviews', 'x.json'),
      ['reviews:add-login', 'groups'],
    ],
    ['changes/archive/2026-11-02-add-signup/.stargaze/reviews/x.json', ['history', 'groups']],
    ['changes/add-login/.stargaze/log.jsonl', ['log:add-login']],
    ['.stargaze/usage.jsonl', ['usage']],
    ['changes/add-login/.stargaze/usage.jsonl', ['usage']],
    ['changes/archive/2026-11-02-add-signup/.stargaze/usage.jsonl', ['history', 'groups']],
    [join('changes', 'add-login', '.stargaze', 'log.jsonl'), ['log:add-login']],
    ['changes/archive/2026-11-02-add-signup/.stargaze/log.jsonl', ['history', 'groups']],
    ['.stargaze/groups.yaml', ['groups']],
    [join('.stargaze', 'groups.yaml'), ['groups']],
    ['.stargaze/requests/3.json', ['requests']],
    ['.stargaze/requests/session.json', ['requests']],
    ['.stargaze/requests', ['requests']],
    ['.stargaze', ['groups']],
    ['.stargaze/groups.yml', []],
    ['.stargaze/other.yaml', []],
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

    expect(await batch).toEqual(['change:add-login', 'groups']);
    const login = stargaze.model().changes.find((c) => c.id === 'add-login');
    expect(login?.progress).toEqual({ completed: 5, total: 11, inProgress: 2 });
    for (const change of others) {
      expect(stargaze.model().changes.find((c) => c.id === change.id)).toBe(change);
    }
  });

  test('spec scenario: a newly created change appears in the change list', async () => {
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
    const activeBefore = stargaze.model().changes.length;

    const batch = nextBatch((listener) => stargaze.onInvalidate(listener));
    const folder = join(root, 'openspec', 'changes', 'add-search-v2');
    mkdirSync(folder);
    writeFileSync(join(folder, 'proposal.md'), '# Proposal\n');

    expect(await batch).toEqual(['change:add-search-v2', 'groups']);
    const added = stargaze.model().changes.find((c) => c.id === 'add-search-v2');
    expect(added?.state).toBe('planning');
    expect(added?.files).toEqual(['proposal.md']);
    expect(stargaze.model().changes).toHaveLength(activeBefore + 1);
    expect(stargaze.model().summary.activeByState.planning).toBeGreaterThan(0);
  });

  test('writing a review file emits one reviews:<id> event and leaves the change model alone', async () => {
    const root = copySample();
    const stargaze = createStargazeServer({
      root,
      webDir: root,
      version: '0.0.0',
      userDir: NO_USER_DIR,
      watch: FAST,
    });
    cleanups.push(() => stargaze.close());
    await stargaze.listen(0);
    const before = stargaze.model().changes.find((change) => change.id === 'add-login');
    const batches: Scope[][] = [];
    let notify: ((scopes: Scope[]) => void) | undefined;
    stargaze.onInvalidate((scopes) => {
      batches.push(scopes);
      notify?.(scopes);
    });

    // What `stargaze approval wait` does: write a pending request outside the server.
    const first = nextBatch((listener) => (notify = listener));
    const changeDir = join(root, 'openspec', 'changes', 'add-login');
    // (It also creates the .stargaze folder, which holds the log too.)
    requestReview(changeDir, { type: 'change' });
    expect([...(await first)].sort()).toEqual([
      'gates:add-login',
      'groups',
      'log:add-login',
      'reviews:add-login',
    ]);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(batches).toHaveLength(1);
    // Only review state changed: the reader kept the same change object.
    expect(stargaze.model().changes.find((change) => change.id === 'add-login')).toBe(before);

    // Deciding it (an atomic rewrite of the same file) is one more event.
    const second = nextBatch((listener) => (notify = listener));
    decide(changeDir, { scope: { type: 'change' }, status: 'approved' }, [], () => null);
    expect([...(await second)].sort()).toEqual(['groups', 'reviews:add-login']);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(batches).toHaveLength(2);
  });

  test('a gate skip record emits one gates:<id> event, refreshes the list, and leaves the tasks alone', async () => {
    const root = copySample();
    const changeDir = join(root, 'openspec', 'changes', 'add-login');
    mkdirSync(join(changeDir, '.stargaze'));
    const stargaze = createStargazeServer({
      root,
      webDir: root,
      version: '0.0.0',
      userDir: NO_USER_DIR,
      watch: FAST,
    });
    cleanups.push(() => stargaze.close());
    const base = `http://${HOST}:${await stargaze.listen(0)}`;
    const before = stargaze.model().changes.find((change) => change.id === 'add-login');
    const listed = async () =>
      (
        (await (await fetch(`${base}/api/project`)).json()) as {
          changes: { id: string; gateSkipped: boolean }[];
        }
      ).changes.find((change) => change.id === 'add-login')!.gateSkipped;
    expect(await listed()).toBe(false);

    const batch = nextBatch((listener) => stargaze.onInvalidate(listener));
    recordSkip(changeDir, { gate: 'implement', missing: ['The plan is not approved yet'] });
    expect(await batch).toEqual(['gates:add-login']);
    expect(stargaze.model().changes.find((change) => change.id === 'add-login')).toBe(before);
    expect(await listed()).toBe(true);
  });

  test('appending a log entry emits one log:<id> event and leaves the change model alone', async () => {
    const root = copySample();
    const stargaze = createStargazeServer({
      root,
      webDir: root,
      version: '0.0.0',
      userDir: NO_USER_DIR,
      watch: FAST,
    });
    cleanups.push(() => stargaze.close());
    await stargaze.listen(0);
    const before = stargaze.model().changes.find((change) => change.id === 'add-login');
    const batches: Scope[][] = [];
    let notify: ((scopes: Scope[]) => void) | undefined;
    stargaze.onInvalidate((scopes) => {
      batches.push(scopes);
      notify?.(scopes);
    });

    const changeDir = join(root, 'openspec', 'changes', 'add-login');
    const entry = {
      v: 1 as const,
      type: 'note' as const,
      source: 'agent' as const,
      taskId: '1.1',
      taskText: 'Task',
      section: null,
      at: new Date().toISOString(),
      note: 'A note',
    };
    // The first entry creates the .stargaze folder (which holds reviews too) and the file.
    const created = nextBatch((listener) => (notify = listener));
    appendEntries(changeDir, [entry]);
    expect([...(await created)].sort()).toEqual([
      'gates:add-login',
      'groups',
      'log:add-login',
      'reviews:add-login',
    ]);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(batches).toHaveLength(1);
    // Each later entry is one log event, and only that.
    for (const expected of [2, 3]) {
      const next = nextBatch((listener) => (notify = listener));
      appendEntries(changeDir, [entry]);
      expect(await next).toEqual(['log:add-login']);
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(batches).toHaveLength(expected);
    }
    expect(stargaze.model().changes.find((change) => change.id === 'add-login')).toBe(before);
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

    expect(await first).toEqual(['change:add-export', 'change:add-search', 'groups', 'specs']);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(batches).toHaveLength(1);
  });

  test('a new request file emits only the requests scope', async () => {
    const root = copySample();
    // The first request also creates `.stargaze/`, which counts for groups; this checks the next one.
    createRequest(root, { kind: 'propose', change: null, text: 'first' });
    let notify: (scopes: Scope[]) => void = () => {};
    const batch = nextBatch((listener) => (notify = listener));
    const watcher = watchProject(root, (scopes) => notify(scopes), FAST);
    cleanups.push(() => watcher.close());
    await watcher.ready;
    createRequest(root, { kind: 'propose', change: null, text: 'CSV export' });
    expect(await batch).toEqual(['requests']);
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

describe('groups', () => {
  /** A watched server on a throwaway copy of the groups fixture. */
  async function groupsServer() {
    const root = mkdtempSync(join(tmpdir(), 'stargaze-groups-'));
    cpSync(join(FIXTURES, 'groups'), root, { recursive: true });
    cleanups.push(() => rmSync(root, { recursive: true, force: true }));
    const stargaze = createStargazeServer({
      root,
      webDir: join(root, 'no-web'),
      version: '0',
      userDir: NO_USER_DIR,
      watch: FAST,
    });
    const base = `http://127.0.0.1:${await stargaze.listen(0)}`;
    cleanups.push(() => stargaze.close());
    const v1 = async () => {
      const response = await fetch(`${base}/api/groups/v1`);
      return (await response.json()) as {
        done: number;
        current: string | null;
        members: { name: string; state: string }[];
      };
    };
    return { root, stargaze, v1 };
  }

  test('spec scenario: editing groups.yaml emits a groups event and the group shows the extra member', async () => {
    const { root, stargaze, v1 } = await groupsServer();
    const model = stargaze.model();
    const batch = nextBatch((listener) => stargaze.onInvalidate(listener));
    const file = join(root, 'openspec', '.stargaze', 'groups.yaml');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(
        '      - add-search # does',
        '      - add-profile\n      - add-search # does',
      ),
    );

    expect(await batch).toEqual(['groups']);
    expect(stargaze.model()).toBe(model); // The project model is not re-read.
    const group = await v1();
    expect(group.members.map((member) => member.name)).toEqual([
      'add-signup',
      'add-login',
      'add-profile',
      'add-search',
    ]);
    expect(group.done).toBe(2);
  });

  test('spec scenario: archiving a member emits a groups event and counts it as done', async () => {
    const { root, stargaze, v1 } = await groupsServer();
    expect((await v1()).done).toBe(1);
    const scopes = new Set<Scope>();
    const archived = new Promise<void>((resolve) => {
      stargaze.onInvalidate((batch) => {
        for (const scope of batch) scopes.add(scope);
        if (stargaze.model().archived.some((change) => change.id === '2026-12-14-add-login')) {
          resolve();
        }
      });
    });
    // What `openspec archive` does to the change folder.
    const changes = join(root, 'openspec', 'changes');
    renameSync(join(changes, 'add-login'), join(changes, 'archive', '2026-12-14-add-login'));

    await archived;
    expect(scopes).toContain('groups');
    expect(scopes).toContain('history');
    const group = await v1();
    expect(group.members.map((member) => [member.name, member.state])).toEqual([
      ['add-signup', 'archived'],
      ['add-login', 'archived'],
      ['add-search', 'planned'],
    ]);
    expect(group).toMatchObject({ done: 2, current: 'add-search' });
  }, 15000);
});
