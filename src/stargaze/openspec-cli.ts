import { type Command, findCommand } from './command.js';

/*
 * The `openspec` CLI, for deterministic actions such as archive. It is found as the agents
 * are (see command.ts and agents.ts) and run without a shell.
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
