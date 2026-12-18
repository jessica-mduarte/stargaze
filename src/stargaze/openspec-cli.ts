import { accessSync, constants, readFileSync, statSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';

/*
 * Finds the `openspec` command so the dashboard can run it without a shell: first the
 * project's `node_modules/.bin`, then each PATH folder. A standalone executable or a plain
 * script is run directly. An npm `.cmd` shim on Windows cannot be spawned without a shell,
 * so the package's own `bin` script is run with this Node instead.
 */

export interface OpenSpecCli {
  /** The program to spawn. */
  file: string;
  /** Arguments that come before the command's own (the script, for a `.cmd` shim). */
  prefix: string[];
}

const PACKAGE = ['@fission-ai', 'openspec'];

export function findOpenSpecCli(
  root: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
): OpenSpecCli | null {
  const path = env.PATH ?? env.Path ?? '';
  const dirs = [join(root, 'node_modules', '.bin'), ...path.split(delimiter).filter(Boolean)];
  for (const dir of dirs) {
    const found = platform === 'win32' ? windowsCandidate(dir) : unixCandidate(dir);
    if (found) return found;
  }
  return null;
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

function unixCandidate(dir: string): OpenSpecCli | null {
  const file = join(dir, 'openspec');
  if (!isFile(file)) return null;
  try {
    accessSync(file, constants.X_OK);
    return { file, prefix: [] };
  } catch {
    return null;
  }
}

function windowsCandidate(dir: string): OpenSpecCli | null {
  const exe = join(dir, 'openspec.exe');
  if (isFile(exe)) return { file: exe, prefix: [] };
  if (!isFile(join(dir, 'openspec.cmd'))) return null;
  // Global npm installs keep packages in `<dir>/node_modules`; local ones sit next to `.bin`.
  for (const packageDir of [
    join(dir, 'node_modules', ...PACKAGE),
    join(dirname(dir), ...PACKAGE),
  ]) {
    const script = binScript(packageDir);
    if (script) return { file: process.execPath, prefix: [script] };
  }
  return null;
}

/** The package's `openspec` bin script, when the package and the script exist. */
function binScript(packageDir: string): string | null {
  try {
    const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as {
      bin?: string | Record<string, string>;
    };
    const bin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.openspec;
    if (!bin) return null;
    const script = resolve(packageDir, bin);
    return isFile(script) ? script : null;
  } catch {
    return null;
  }
}
