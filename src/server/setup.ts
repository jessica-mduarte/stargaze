import type { OpenSpecCli } from '../stargaze/openspec-cli.js';
import { cliOutput, runCli } from './run-cli.js';

/*
 * Sets up OpenSpec in a folder from the dashboard (design D3 of add-project-onboarding):
 * the user's own `openspec init`, with the skills kept in the project and no questions.
 * The artifact language is not passed: the agent writes it into the steering.
 */

export const INIT_TIMEOUT_MS = 2 * 60_000;
export const INIT_ARGS = ['init', '--tools', 'claude', '--scope', 'project', '--no-animation'];

export type InitResult =
  { ok: true; output: string } | { ok: false; error: string; output: string };

export async function runInit(
  folder: string,
  cli: OpenSpecCli,
  timeoutMs = INIT_TIMEOUT_MS,
): Promise<InitResult> {
  const run = await runCli(folder, cli, INIT_ARGS, timeoutMs);
  const output = cliOutput(run);
  if (!run.ended) return { ok: false, error: run.error, output };
  if (run.code === 0) return { ok: true, output };
  return { ok: false, error: `openspec init exited with code ${run.code}`, output };
}
