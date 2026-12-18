import { spawn } from 'node:child_process';
import type { OpenSpecCli } from '../stargaze/openspec-cli.js';

/*
 * Runs `openspec archive <change> --yes --json` for the dashboard: no shell, the arguments
 * passed separately, a time limit, and the result read from the CLI's JSON. Stargaze never
 * retries or edits files itself; on failure the page shows the CLI's own words.
 */

export const ARCHIVE_TIMEOUT_MS = 2 * 60_000;

export type ArchiveResult =
  | { ok: true; archivedAs: string; warnings: string[]; output: string }
  | { ok: false; error: string; output: string };

interface ArchiveJson {
  archive?: { archivedAs?: string; warnings?: string[] } | null;
  status?: { message?: string; fix?: string }[];
}

export function runArchive(
  root: string,
  change: string,
  cli: OpenSpecCli,
  timeoutMs = ARCHIVE_TIMEOUT_MS,
): Promise<ArchiveResult> {
  return new Promise((resolve) => {
    const child = spawn(cli.file, [...cli.prefix, 'archive', change, '--yes', '--json'], {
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
      resolve({ ok: false, error: `Could not run openspec: ${error.message}`, output: '' });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      const output = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
      if (timedOut) {
        resolve({
          ok: false,
          error: `openspec did not finish within ${timeoutMs / 1000} s`,
          output,
        });
        return;
      }
      let json: ArchiveJson | null = null;
      try {
        json = JSON.parse(stdout) as ArchiveJson;
      } catch {
        // Not JSON: an older CLI, or a crash; the raw output is shown.
      }
      const archivedAs = json?.archive?.archivedAs;
      if (code === 0 && archivedAs) {
        resolve({ ok: true, archivedAs, warnings: json?.archive?.warnings ?? [], output });
        return;
      }
      const messages = (json?.status ?? [])
        .map((status) => [status.message, status.fix].filter(Boolean).join(' '))
        .filter(Boolean);
      resolve({
        ok: false,
        error: messages.join('\n') || `openspec exited with code ${code}`,
        output,
      });
    });
  });
}
