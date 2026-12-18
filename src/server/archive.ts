import type { OpenSpecCli } from '../stargaze/openspec-cli.js';
import { cliOutput, runCli } from './run-cli.js';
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

export async function runArchive(
  root: string,
  change: string,
  cli: OpenSpecCli,
  timeoutMs = ARCHIVE_TIMEOUT_MS,
): Promise<ArchiveResult> {
  const run = await runCli(root, cli, ['archive', change, '--yes', '--json'], timeoutMs);
  const output = cliOutput(run);
  if (!run.ended) return { ok: false, error: run.error, output };
  let json: ArchiveJson | null = null;
  try {
    json = JSON.parse(run.stdout) as ArchiveJson;
  } catch {
    // Not JSON: an older CLI, or a crash; the raw output is shown.
  }
  const archivedAs = json?.archive?.archivedAs;
  if (run.code === 0 && archivedAs) {
    return { ok: true, archivedAs, warnings: json?.archive?.warnings ?? [], output };
  }
  const messages = (json?.status ?? [])
    .map((status) => [status.message, status.fix].filter(Boolean).join(' '))
    .filter(Boolean);
  return {
    ok: false,
    error: messages.join('\n') || `openspec exited with code ${run.code}`,
    output,
  };
}
