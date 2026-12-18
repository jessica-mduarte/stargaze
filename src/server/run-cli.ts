import { spawn } from 'node:child_process';
import type { OpenSpecCli } from '../stargaze/openspec-cli.js';

/** How a CLI run ended: its exit code and output, or why it did not finish. */
export type CliRun =
  | { ended: true; code: number | null; stdout: string; stderr: string }
  | { ended: false; error: string; stdout: string; stderr: string };

/**
 * Runs the `openspec` CLI for the dashboard: no shell, the arguments passed separately,
 * stdin closed so it never waits for an answer, and a time limit.
 */
export function runCli(
  root: string,
  cli: OpenSpecCli,
  args: string[],
  timeoutMs: number,
): Promise<CliRun> {
  return new Promise((resolve) => {
    const child = spawn(cli.file, [...cli.prefix, ...args], {
      cwd: root,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.once('error', (error) => {
      clearTimeout(timer);
      resolve({ ended: false, error: `Could not run openspec: ${error.message}`, stdout, stderr });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        const error = `openspec did not finish within ${timeoutMs / 1000} s`;
        resolve({ ended: false, error, stdout, stderr });
        return;
      }
      resolve({ ended: true, code, stdout, stderr });
    });
  });
}

/** The output to show the user: stdout, then stderr. */
export const cliOutput = (run: CliRun) =>
  [run.stdout.trim(), run.stderr.trim()].filter(Boolean).join('\n');
