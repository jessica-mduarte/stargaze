import { accessSync, constants, readFileSync, statSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';

/*
 * Finds a command-line program so Stargaze can run it without a shell: first the project's
 * `node_modules/.bin`, then each PATH folder, then any extra folders the program's installer
 * uses. A standalone executable or a plain script is run directly. An npm `.cmd` shim on
 * Windows cannot be spawned without a shell, so the package's own `bin` script is run with
 * this Node instead (or directly, when the package's bin is itself an executable).
 */

export interface Command {
  /** The program to spawn. */
  file: string;
  /** Arguments that come before the command's own (the script, for a `.cmd` shim). */
  prefix: string[];
}

export interface CommandSpec {
  /** The executable's name without extension, also the `bin` key in the package. */
  name: string;
  /** The npm package that provides it, as path segments (`['@scope', 'name']`). */
  packagePath: string[];
  /** Folders searched after the PATH. */
  extraDirs?: string[];
}

export function findCommand(
  spec: CommandSpec,
  root: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
): Command | null {
  const path = env.PATH ?? env.Path ?? '';
  const dirs = [
    join(root, 'node_modules', '.bin'),
    ...path.split(delimiter).filter(Boolean),
    ...(spec.extraDirs ?? []),
  ];
  for (const dir of dirs) {
    const found = platform === 'win32' ? windowsCandidate(spec, dir) : unixCandidate(spec, dir);
    if (found) return found;
  }
  return null;
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
}

function unixCandidate(spec: CommandSpec, dir: string): Command | null {
  const file = join(dir, spec.name);
  if (!isFile(file)) return null;
  try {
    accessSync(file, constants.X_OK);
    return { file, prefix: [] };
  } catch {
    return null;
  }
}

function windowsCandidate(spec: CommandSpec, dir: string): Command | null {
  const exe = join(dir, `${spec.name}.exe`);
  if (isFile(exe)) return { file: exe, prefix: [] };
  if (!isFile(join(dir, `${spec.name}.cmd`))) return null;
  // Global npm installs keep packages in `<dir>/node_modules`; local ones sit next to `.bin`.
  for (const packageDir of [
    join(dir, 'node_modules', ...spec.packagePath),
    join(dirname(dir), ...spec.packagePath),
  ]) {
    const script = binScript(packageDir, spec.name);
    if (!script) continue;
    return /\.exe$/i.test(script)
      ? { file: script, prefix: [] }
      : { file: process.execPath, prefix: [script] };
  }
  return null;
}

/** The package's bin script for `name`, when the package and the script exist. */
function binScript(packageDir: string, name: string): string | null {
  try {
    const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as {
      bin?: string | Record<string, string>;
    };
    const bin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.[name];
    if (!bin) return null;
    const script = resolve(packageDir, bin);
    return isFile(script) ? script : null;
  } catch {
    return null;
  }
}
