import { execFile } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import type { FileStatus, LogFile } from './logs.js';

/*
 * Git checkpoints: a snapshot of the project's working tree as a git tree object, made
 * without touching the user's git state. The user's index is copied to a temporary file
 * (keeping its stat cache, so only changed files are re-read), `git add -A` and
 * `git write-tree` run against that copy, and the copy is deleted. The only trace is
 * unreachable loose objects in `.git/objects`, which a normal `git gc` removes: no refs,
 * commits, stash entries or index changes. Comparing two checkpoints gives the files
 * and lines changed in between. The `openspec/` folder is left out: the plan is not the
 * work being logged.
 */

export interface GitProject {
  /** The project root (where `openspec/` is); git commands run here. */
  root: string;
  /** Absolute path of the user's index file. */
  indexPath: string;
}

const EXCLUDED = 'openspec';

/** Runs git and resolves with its stdout. Rejects when git is missing or fails. */
function git(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      {
        cwd,
        // Optional locks off: no git command here may refresh the user's index as a side effect.
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', ...env },
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

/** The project's git work tree, or null when it has none or git is not installed. */
export async function findGitProject(root: string): Promise<GitProject | null> {
  try {
    const output = await git(['rev-parse', '--is-inside-work-tree', '--git-path', 'index'], root);
    const [inside, index] = output.split(/\r?\n/);
    if (inside !== 'true' || !index) return null;
    return { root, indexPath: isAbsolute(index) ? index : join(root, index) };
  } catch {
    return null;
  }
}

/** Snapshots the working tree (minus `openspec/`) and returns the tree id. */
export async function takeCheckpoint(project: GitProject): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'stargaze-index-'));
  const index = join(dir, 'index');
  try {
    try {
      copyFileSync(project.indexPath, index);
    } catch (error) {
      // A new repository has no index yet: git starts the temporary one from nothing.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const env = { GIT_INDEX_FILE: index };
    await git(['add', '-A', '--', '.', `:(exclude)${EXCLUDED}`], project.root, env);
    return (await git(['write-tree'], project.root, env)).trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const STATUS: Record<string, FileStatus> = {
  A: 'added',
  M: 'modified',
  T: 'modified',
  D: 'deleted',
  R: 'renamed',
};

/**
 * Files changed between two checkpoints, with line counts (null for binary files), and
 * paths relative to the project root. Renames are detected as git does by default.
 */
export async function diffCheckpoints(
  project: GitProject,
  from: string,
  to: string,
): Promise<LogFile[]> {
  if (from === to) return [];
  const diff = (format: string) =>
    git(['diff-tree', '-r', '-M', '--relative', '-z', format, from, to], project.root);
  const [statuses, counts] = await Promise.all([diff('--name-status'), diff('--numstat')]);

  const files: LogFile[] = [];
  const fields = statuses.split('\0');
  for (let index = 0; index < fields.length - 1;) {
    const code = fields[index++]!;
    const status = STATUS[code[0]!];
    if (code[0] === 'R' || code[0] === 'C') {
      const fromPath = fields[index++]!;
      const path = fields[index++]!;
      files.push({ path, status: status ?? 'added', from: fromPath, added: null, removed: null });
    } else {
      files.push({
        path: fields[index++]!,
        status: status ?? 'modified',
        added: null,
        removed: null,
      });
    }
  }

  // Numstat with -z: "added\tremoved\tpath\0", or for a rename "added\tremoved\t\0old\0new\0".
  const lines = new Map<string, [number | null, number | null]>();
  const parts = counts.split('\0');
  for (let index = 0; index < parts.length - 1;) {
    const [added, removed, path] = parts[index++]!.split('\t');
    const target = path === '' ? (index++, parts[index++]!) : path!;
    const count = (text: string | undefined) =>
      text === '-' || text === undefined ? null : Number(text);
    lines.set(target, [count(added), count(removed)]);
  }
  for (const file of files) {
    const [added, removed] = lines.get(file.path) ?? [null, null];
    file.added = added;
    file.removed = removed;
  }
  return files.filter((file) => !isExcluded(file.path));
}

function isExcluded(path: string): boolean {
  return path === EXCLUDED || path.startsWith(`${EXCLUDED}/`);
}
