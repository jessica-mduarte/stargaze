import { homedir } from 'node:os';
import { join } from 'node:path';
import { type Command, findCommand } from './command.js';

/*
 * The two programs Stargaze runs: the `openspec` CLI, for deterministic actions such as
 * archive, and the user's own Claude Code, for the dashboard session. Both are found the
 * same way (see command.ts) and run without a shell.
 */

export type OpenSpecCli = Command;

export function findOpenSpecCli(
  root: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
): OpenSpecCli | null {
  return findCommand(
    { name: 'openspec', packagePath: ['@fission-ai', 'openspec'] },
    root,
    env,
    platform,
  );
}

/**
 * Claude Code: an npm install, or the native installer's `~/.local/bin`, which is searched
 * even when it is missing from the PATH.
 */
export function findClaudeCli(
  root: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): Command | null {
  return findCommand(
    {
      name: 'claude',
      packagePath: ['@anthropic-ai', 'claude-code'],
      extraDirs: [join(home, '.local', 'bin')],
    },
    root,
    env,
    platform,
  );
}
