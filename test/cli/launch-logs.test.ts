import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { launch, type LaunchDeps } from '../../src/cli/launch.js';
import { readLog } from '../../src/stargaze/logs.js';

/*
 * Implementation logging as `stargaze` starts it: a temporary project, the real launch
 * with logs on, the real file watcher, and git when the project has it.
 */

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const CHANGE = join('openspec', 'changes', 'add-login');

const cleanups: (() => Promise<unknown> | unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function project(withGit: boolean): string {
  const root = tempDir('stargaze-launch-logs-');
  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write(join(CHANGE, 'proposal.md'), '# Proposal\n');
  write(join(CHANGE, 'tasks.md'), '## 1. Work\n\n- [x] 1.1 Done before\n- [ ] 1.2 Add routes\n');
  write('src/app.ts', 'one\n');
  if (withGit) {
    const git = (args: string[]) => execFileSync('git', args, { cwd: root });
    git(['init', '-q']);
    git(['config', 'user.email', 'test@example.com']);
    git(['config', 'user.name', 'Test']);
    git(['config', 'core.autocrlf', 'false']);
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'start']);
  }
  return root;
}

async function start(root: string) {
  const output = { out: '', err: '' };
  const deps: LaunchDeps = {
    cwd: root,
    version: '0',
    webDir: join(FIXTURES, 'no-web'),
    userDir: join(FIXTURES, 'empty', 'openspec', 'specs'),
    out: (text) => (output.out += text),
    err: (text) => (output.err += text),
    openBrowser: async () => undefined,
    recordDir: tempDir('stargaze-records-'),
    basePort: 4900 + Math.floor(Math.random() * 500),
    logs: true,
  };
  const result = await launch({ open: false }, deps);
  if (result.stop) cleanups.push(() => result.stop());
  if (result.code !== 0 || result.reused) throw new Error(output.err);
  return { result, output };
}

const checkTask = (root: string) => {
  const path = join(root, CHANGE, 'tasks.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace('- [ ] 1.2', '- [x] 1.2'));
};

test('the address is printed before the startup checkpoint is done; missed and new completions are logged', async () => {
  const root = project(true);
  const { result, output } = await start(root);

  // launch() has returned with the address printed, and the checkpoint is still running.
  expect(output.out).toContain(`Dashboard: ${result.url}`);
  let checkpointDone = false;
  const startup = result.server.startLogs(() => undefined).then(() => (checkpointDone = true));
  expect(checkpointDone).toBe(false);
  await startup;
  expect(checkpointDone).toBe(true);

  // Catch-up: 1.1 was checked before the dashboard started.
  expect(readLog(join(root, CHANGE)).entries).toEqual([
    expect.objectContaining({ type: 'reconciled', source: 'startup', taskId: '1.1' }),
  ]);

  // A completion while it runs, picked up by the file watcher.
  writeFileSync(join(root, 'src', 'app.ts'), 'one\ntwo\n');
  checkTask(root);
  await vi.waitFor(() => expect(readLog(join(root, CHANGE)).entries).toHaveLength(2), {
    timeout: 10_000,
    interval: 100,
  });
  expect(readLog(join(root, CHANGE)).entries[1]).toMatchObject({
    type: 'task-complete',
    source: 'watcher',
    taskId: '1.2',
    files: [{ path: 'src/app.ts', status: 'modified', added: 1, removed: 0 }],
  });
  expect(output.err).toBe('');
});

test('spec scenario: without git, entries are still recorded without statistics', async () => {
  const root = project(false);
  const { result, output } = await start(root);
  await result.server.startLogs(() => undefined);
  checkTask(root);
  await vi.waitFor(() => expect(readLog(join(root, CHANGE)).entries).toHaveLength(2), {
    timeout: 10_000,
    interval: 100,
  });
  const [reconciled, completed] = readLog(join(root, CHANGE)).entries;
  expect(reconciled).toMatchObject({ type: 'reconciled', taskId: '1.1' });
  expect(completed).toMatchObject({ type: 'task-complete', taskId: '1.2', noStats: 'no-git' });
  expect(completed!.files).toBeUndefined();
  expect(output.err).toBe('');
});
