import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  diffCheckpoints,
  findGitProject,
  takeCheckpoint,
} from '../../src/stargaze/git-checkpoint.js';
import { totalsOf } from '../../src/stargaze/logs.js';

let repo: string;

/** Runs git in the test repo, never refreshing its index as a side effect. */
function git(args: string[], cwd = repo): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
}

const lines = (count: number, prefix = 'line') =>
  Array.from({ length: count }, (_, index) => `${prefix} ${index + 1}`).join('\n') + '\n';

function write(path: string, text: string | Buffer) {
  mkdirSync(join(repo, path, '..'), { recursive: true });
  writeFileSync(join(repo, path), text);
}

/** Everything about the repository's git state the user could see or depend on. */
function gitState() {
  return {
    index: createHash('sha256')
      .update(readFileSync(join(repo, '.git', 'index')))
      .digest('hex'),
    status: git(['status', '--porcelain=v1', '--untracked-files=all']),
    stash: git(['stash', 'list']),
    log: git(['log', '--all', '--format=%H %s']),
    refs: git(['for-each-ref']),
  };
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'stargaze-git-'));
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'Test']);
  git(['config', 'core.autocrlf', 'false']);
  write('.gitignore', 'node_modules/\n');
  write('src/routes.ts', lines(20));
  write('src/old-name.ts', lines(30, 'stable'));
  write('README.md', 'Hello\n');
  write('openspec/changes/add-login/tasks.md', '- [ ] 1.1 Add routes\n');
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'start']);
  // Something staged but not committed, which must stay staged exactly as it is.
  write('README.md', 'Hello\nStaged line\n');
  git(['add', 'README.md']);
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

test('a folder outside git, or with git missing, has no git project', async () => {
  const plain = mkdtempSync(join(tmpdir(), 'stargaze-nogit-'));
  try {
    expect(await findGitProject(plain)).toBeNull();
  } finally {
    rmSync(plain, { recursive: true, force: true });
  }
  const path = process.env.PATH;
  process.env.PATH = '';
  try {
    expect(await findGitProject(repo)).toBeNull();
  } finally {
    process.env.PATH = path;
  }
});

test('spec scenario: modified, new untracked, deleted and renamed files are counted, openspec/ is left out', async () => {
  const project = (await findGitProject(repo))!;
  expect(project.indexPath).toBe(join(repo, '.git', 'index'));
  const first = await takeCheckpoint(project);

  // Modified: +40 −5. New and untracked: +60. Deleted: 20 lines. Renamed without edits.
  write('src/routes.ts', lines(20).split('\n').slice(5).join('\n') + lines(40, 'new'));
  write('src/auth.ts', lines(60));
  rmSync(join(repo, 'README.md'));
  renameSync(join(repo, 'src', 'old-name.ts'), join(repo, 'src', 'new-name.ts'));
  write('logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02, 0x00]));
  write('node_modules/lib/index.js', 'ignored\n');
  write('openspec/changes/add-login/tasks.md', '- [x] 1.1 Add routes\n');

  const before = gitState();
  const second = await takeCheckpoint(project);
  const files = await diffCheckpoints(project, first, second);
  expect(gitState()).toEqual(before);

  const byPath = Object.fromEntries(files.map((file) => [file.path, file]));
  expect(Object.keys(byPath).sort()).toEqual([
    'README.md',
    'logo.png',
    'src/auth.ts',
    'src/new-name.ts',
    'src/routes.ts',
  ]);
  expect(byPath['src/routes.ts']).toEqual({
    path: 'src/routes.ts',
    status: 'modified',
    added: 40,
    removed: 5,
  });
  expect(byPath['src/auth.ts']).toEqual({
    path: 'src/auth.ts',
    status: 'added',
    added: 60,
    removed: 0,
  });
  // The staged README (2 lines) is what the checkpoint started from.
  expect(byPath['README.md']).toEqual({
    path: 'README.md',
    status: 'deleted',
    added: 0,
    removed: 2,
  });
  expect(byPath['src/new-name.ts']).toEqual({
    path: 'src/new-name.ts',
    status: 'renamed',
    from: 'src/old-name.ts',
    added: 0,
    removed: 0,
  });
  expect(byPath['logo.png']).toEqual({
    path: 'logo.png',
    status: 'added',
    added: null,
    removed: null,
  });
  expect(totalsOf(files)).toEqual({ files: 5, added: 100, removed: 7 });
});

test('spec scenario: git status, stash list and log are unchanged by checkpoints', async () => {
  write('src/routes.ts', lines(25));
  write('draft.txt', 'untracked\n');
  git(['stash', 'push', '-q', '--', 'src/routes.ts']);
  write('src/routes.ts', lines(22));
  const before = gitState();

  const project = (await findGitProject(repo))!;
  const first = await takeCheckpoint(project);
  write('src/auth.ts', lines(3));
  const second = await takeCheckpoint(project);
  expect(await diffCheckpoints(project, first, second)).toEqual([
    { path: 'src/auth.ts', status: 'added', added: 3, removed: 0 },
  ]);
  rmSync(join(repo, 'src', 'auth.ts'));

  expect(gitState()).toEqual(before);
  expect(git(['stash', 'list'])).toMatch(/^stash@\{0\}/);
});

test('no changes between checkpoints gives the same tree and no files', async () => {
  const project = (await findGitProject(repo))!;
  const first = await takeCheckpoint(project);
  const second = await takeCheckpoint(project);
  expect(second).toBe(first);
  expect(await diffCheckpoints(project, first, second)).toEqual([]);
});

test('a project in a subfolder of the repository reports paths from its own root', async () => {
  write('app/openspec/config.yaml', 'schema: spec-driven\n');
  write('app/src/main.ts', lines(2));
  write('other/notes.txt', lines(1));
  const project = (await findGitProject(join(repo, 'app')))!;
  const first = await takeCheckpoint(project);
  write('app/src/main.ts', lines(4));
  write('app/openspec/config.yaml', 'schema: other\n');
  write('other/notes.txt', lines(9));
  const second = await takeCheckpoint(project);
  expect(await diffCheckpoints(project, first, second)).toEqual([
    { path: 'src/main.ts', status: 'modified', added: 2, removed: 0 },
  ]);
});

describe('a repository without commits', () => {
  test('works from an empty index', async () => {
    const fresh = mkdtempSync(join(tmpdir(), 'stargaze-fresh-'));
    try {
      git(['init', '-q'], fresh);
      writeFileSync(join(fresh, 'a.txt'), 'one\n');
      const project = (await findGitProject(fresh))!;
      const first = await takeCheckpoint(project);
      writeFileSync(join(fresh, 'a.txt'), 'one\ntwo\n');
      const second = await takeCheckpoint(project);
      expect(await diffCheckpoints(project, first, second)).toEqual([
        { path: 'a.txt', status: 'modified', added: 1, removed: 0 },
      ]);
      expect(git(['status', '--porcelain'], fresh)).toBe('?? a.txt\n');
    } finally {
      rmSync(fresh, { recursive: true, force: true });
    }
  });
});
