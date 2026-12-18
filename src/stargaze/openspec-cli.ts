import { homedir } from 'node:os';
import { findAgent } from './agents.js';
import { type Command, findCommand } from './command.js';

/*
 * The `openspec` CLI, for deterministic actions such as archive, and Claude Code, the
 * default agent of the dashboard session (the others are in agents.ts). Both are found the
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

/** Claude Code, found as the `claude` agent (see agents.ts). */
export function findClaudeCli(
  root: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): Command | null {
  return findAgent('claude', root, env, platform, home);
}
