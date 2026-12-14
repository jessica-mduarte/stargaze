import { readFileSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { discoverChanges } from '../core/changes.js';
import { loadProjectConfig } from '../core/config.js';
import { readChange, type ChangeModel, type ReadOptions } from '../core/project.js';
import { findOpenSpecRoot } from '../core/root.js';
import {
  artifactFiles,
  openRequest,
  readRounds,
  reviewsDir,
  scopeState,
  type ReviewScope,
  type ScopeState,
} from '../stargaze/reviews.js';

/*
 * `stargaze approval wait|status`: the agent's side of reviews. Both work without the
 * dashboard running: they read and write the review files directly. Output is plain,
 * short text, because an agent pays for every line it reads.
 *
 * Exit codes of `wait`: 0 approved, 1 error, 2 timed out (still pending), 3 changes requested.
 */

export const EXIT = { approved: 0, error: 1, timeout: 2, changesRequested: 3 } as const;
export const DEFAULT_TIMEOUT_MS = 5 * 60_000;
export const POLL_MS = 2000;

export const APPROVAL_USAGE = `Usage: stargaze approval wait <change> [--artifact <id>] [--timeout <duration>]
       stargaze approval status <change> [--artifact <id>]

wait    Asks for a review of the change (or one artifact) unless it is already
        approved, then waits for the decision. Exit codes: 0 approved,
        2 still pending after the timeout (run it again to keep waiting),
        3 changes requested (the comments are printed), 1 error.
status  Prints the current review state in one line.

Options:
  --artifact <id>       Review one artifact (such as design) instead of the whole change
  --timeout <duration>  How long wait blocks, such as 90s or 10m (default 5m)
`;

export interface ApprovalDeps {
  cwd: string;
  out: (text: string) => void;
  err: (text: string) => void;
  /** User schema folder override (tests). */
  userDir?: string;
  /** Interval of the fallback check while waiting (default 2 s). */
  pollMs?: number;
}

/** Parses `90s`, `10m`, `1h`, `500ms` or plain seconds; returns milliseconds, or null. */
export function parseDuration(value: string): number | null {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)?$/.exec(value.trim());
  if (!match) return null;
  const unit = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[match[2] ?? 's']!;
  const ms = Number(match[1]) * unit;
  return ms > 0 ? ms : null;
}

export async function approvalCommand(argv: string[], deps: ApprovalDeps): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        artifact: { type: 'string' },
        timeout: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    deps.err(`${(error as Error).message}\n\n${APPROVAL_USAGE}`);
    return EXIT.error;
  }
  const [action, name, ...rest] = parsed.positionals;
  if (parsed.values.help) {
    deps.out(APPROVAL_USAGE);
    return 0;
  }
  if ((action !== 'wait' && action !== 'status') || !name || rest.length > 0) {
    deps.err(APPROVAL_USAGE);
    return EXIT.error;
  }
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  if (parsed.values.timeout !== undefined) {
    const value = parseDuration(parsed.values.timeout);
    if (value === null) {
      deps.err(
        `stargaze: "${parsed.values.timeout}" is not a duration; use a value such as 90s or 10m.\n`,
      );
      return EXIT.error;
    }
    timeoutMs = value;
  }

  const found = findChange(deps.cwd, name, deps);
  if (typeof found === 'string') {
    deps.err(`stargaze: ${found}\n`);
    return EXIT.error;
  }
  const { root, change } = found;
  const artifact = parsed.values.artifact;
  if (artifact !== undefined && !change.artifacts.some((item) => item.id === artifact)) {
    const ids = change.artifacts.map((item) => item.id).join(', ') || 'none';
    deps.err(`stargaze: change "${name}" has no artifact "${artifact}" (artifacts: ${ids}).\n`);
    return EXIT.error;
  }
  const scope: ReviewScope = artifact ? { type: 'artifact', artifact } : { type: 'change' };
  const label = artifact ? `${name} (${artifact})` : name;
  const dir = join(root, ...change.path.split('/'));
  const current = () => currentState(dir, change, scope);

  if (action === 'status') {
    deps.out(`${label}: ${describe(current())}\n`);
    return 0;
  }
  return wait({ dir, change, scope, label, timeoutMs, current, deps });
}

function findChange(
  cwd: string,
  name: string,
  options: ReadOptions,
): { root: string; change: ChangeModel } | string {
  const root = findOpenSpecRoot(cwd);
  if (!root) return 'no OpenSpec project found here (no openspec/ folder at or above this folder).';
  const discovered = discoverChanges(root);
  const location = discovered.active.find((change) => change.id === name);
  if (!location) {
    if (discovered.archived.some((change) => change.id === name || change.name === name)) {
      return `change "${name}" is archived; reviews apply to active changes.`;
    }
    return `no active change named "${name}".`;
  }
  const change = readChange(location, root, loadProjectConfig(root).config.schema, options);
  return { root, change };
}

function currentState(dir: string, change: ChangeModel, scope: ReviewScope): ScopeState {
  // Artifacts are matched again on every check: the agent may add files while waiting.
  return scopeState(readRounds(dir).rounds, scope, artifactFiles(dir, change.artifacts), (path) => {
    try {
      return readFileSync(join(dir, path), 'utf8');
    } catch {
      return null;
    }
  });
}

function describe({ state, changedFiles }: ScopeState): string {
  switch (state) {
    case 'none':
      return 'not reviewed';
    case 'changes-requested':
      return 'changes requested';
    case 'stale':
      return `stale (changed: ${changedFiles.join(', ')})`;
    default:
      return state;
  }
}

/** The decision for the agent: a header line, the message, and one line per comment. */
function changesRequested(label: string, change: ChangeModel, result: ScopeState): string {
  const round = result.round!;
  const lines = [`${label}: changes requested`];
  if (round.message) lines.push(round.message);
  for (const comment of round.comments) {
    const quote = comment.quote ? `"${comment.quote}" — ` : '';
    lines.push(`${change.path}/${comment.file}:${comment.startLine} — ${quote}${comment.text}`);
  }
  return `${lines.join('\n')}\n`;
}

async function wait({
  dir,
  change,
  scope,
  label,
  timeoutMs,
  current,
  deps,
}: {
  dir: string;
  change: ChangeModel;
  scope: ReviewScope;
  label: string;
  timeoutMs: number;
  current: () => ScopeState;
  deps: ApprovalDeps;
}): Promise<number> {
  const start = current().state;
  if (start === 'approved') {
    deps.out(`${label}: approved\n`);
    return EXIT.approved;
  }
  // Waiting again on an open request resumes it. Otherwise (not reviewed, changes requested,
  // stale approval) the plan needs a look, so a new request is opened.
  if (start !== 'pending') openRequest(dir, scope, 'agent');

  return new Promise<number>((resolve) => {
    let watcher: FSWatcher | undefined;
    let done = false;
    const finish = (code: number, text: string) => {
      done = true;
      clearInterval(poll);
      clearTimeout(timer);
      watcher?.close();
      deps.out(text);
      resolve(code);
    };
    const check = () => {
      if (done) return;
      let result: ScopeState;
      try {
        result = current();
      } catch {
        return; // A file being replaced right now; the next check reads it.
      }
      if (result.state === 'approved') finish(EXIT.approved, `${label}: approved\n`);
      else if (result.state === 'changes-requested') {
        finish(EXIT.changesRequested, changesRequested(label, change, result));
      } else if (result.state === 'stale' || result.state === 'none') {
        // Approved, then edited before this check (or the request was deleted): ask again.
        openRequest(dir, scope, 'agent');
      }
    };
    const poll = setInterval(check, deps.pollMs ?? POLL_MS);
    const timer = setTimeout(
      () =>
        finish(
          EXIT.timeout,
          `${label}: still pending; run the same command again to keep waiting.\n`,
        ),
      timeoutMs,
    );
    try {
      watcher = watch(reviewsDir(dir), () => check());
      watcher.on('error', () => watcher?.close());
    } catch {
      // No watching on this file system: the poll still sees the decision.
    }
    check();
  });
}
