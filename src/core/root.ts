import { statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const OPENSPEC_DIR = 'openspec';
export const CONFIG_FILE_NAMES = ['config.yaml', 'config.yml'] as const;

function isDirectory(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

/**
 * Same rule as OpenSpec: an `openspec/` folder makes `dir` a project root only when it
 * has a `specs/` or `changes/` folder or a config file. A bare `openspec/` folder (such
 * as a store layout under the home folder) is skipped, so it cannot capture every
 * project below it.
 */
export function isOpenSpecRoot(dir: string): boolean {
  const openspec = join(dir, OPENSPEC_DIR);
  if (!isDirectory(openspec)) return false;
  return (
    isDirectory(join(openspec, 'specs')) ||
    isDirectory(join(openspec, 'changes')) ||
    CONFIG_FILE_NAMES.some((name) => isFile(join(openspec, name)))
  );
}

/**
 * Finds the nearest project root at or above `startPath` (a folder or a file).
 * Returns the folder that contains `openspec/`, or null when there is none.
 */
export function findOpenSpecRoot(startPath: string): string | null {
  let current = resolve(startPath);
  if (isFile(current)) current = dirname(current);
  for (;;) {
    if (isOpenSpecRoot(current)) return current;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}
