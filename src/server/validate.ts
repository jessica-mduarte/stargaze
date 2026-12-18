import type { OpenSpecCli } from '../stargaze/openspec-cli.js';
import { cliOutput, runCli } from './run-cli.js';

/*
 * Strict validation on demand (add-practice-guidance D2): the user's own
 * `openspec validate --all --strict --json`, run only when the user presses Validate.
 */

export const VALIDATE_TIMEOUT_MS = 60_000;
export const VALIDATE_ARGS = ['validate', '--all', '--strict', '--json'];

export interface ValidationIssue {
  level: string;
  path: string;
  message: string;
}

export interface FailedItem {
  id: string;
  type: 'change' | 'spec';
  issues: ValidationIssue[];
}

export type ValidateResult =
  | { ok: true; checked: number; failed: FailedItem[] }
  | { ok: false; error: string; output: string };

interface ValidateJson {
  items?: { id?: string; type?: string; valid?: boolean; issues?: ValidationIssue[] }[];
}

export async function runValidate(
  root: string,
  cli: OpenSpecCli,
  timeoutMs = VALIDATE_TIMEOUT_MS,
): Promise<ValidateResult> {
  const run = await runCli(root, cli, VALIDATE_ARGS, timeoutMs);
  if (!run.ended) return { ok: false, error: run.error, output: cliOutput(run) };
  let json: ValidateJson | null = null;
  try {
    json = JSON.parse(run.stdout) as ValidateJson;
  } catch {
    // Not JSON: an older CLI, or a crash.
  }
  // The CLI exits with 1 when an item fails; the JSON is the answer either way.
  if (!json || !Array.isArray(json.items)) {
    return {
      ok: false,
      error: `openspec validate exited with code ${run.code}`,
      output: cliOutput(run),
    };
  }
  const failed = json.items
    .filter((item) => item.valid === false)
    .map((item) => ({
      id: String(item.id),
      type: item.type === 'spec' ? ('spec' as const) : ('change' as const),
      issues: (item.issues ?? []).map(({ level, path, message }) => ({ level, path, message })),
    }));
  return { ok: true, checked: json.items.length, failed };
}
