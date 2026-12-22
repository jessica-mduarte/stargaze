import { mkdirSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { parseArgs } from 'node:util';
import { findOpenSpecRoot } from '../core/root.js';
import { readConnection } from '../stargaze/connection.js';
import { requestMessage } from '../stargaze/inbox.js';
import { planChanged } from '../stargaze/parts.js';
import {
  claimRequest,
  finishRequest,
  queuedRequests,
  readRequests,
  requestsDir,
  waitingMarker,
  type AgentRequest,
} from '../stargaze/requests.js';
import { parseDuration, POLL_MS } from './approval.js';

/*
 * `stargaze request wait|status`: the fallback for agents that cannot receive inbox messages.
 * `wait` closes the previous request, then takes the oldest queued one that is not delegated to
 * lanes and prints it, or
 * blocks until one is queued. While it waits it keeps `waiting-<pid>.json` in the requests
 * folder, so the dashboard leaves new requests in the queue for it. Output is plain and short,
 * because an agent pays for every line it reads.
 *
 * Exit codes of `wait`: 0 a request was printed, 1 error, 2 timed out with nothing queued.
 */

export const REQUEST_EXIT = { request: 0, error: 1, timeout: 2 } as const;

export const REQUEST_USAGE = `Usage: stargaze request wait [--done <id>] [--timeout <duration>]
       stargaze request status

wait    For agents that cannot receive dashboard requests as messages (see
        "stargaze connect"). Marks request <id> done when --done is given, then
        prints the oldest queued request, or waits until one arrives.
        Without --timeout it waits indefinitely; run it as a background command.
        Exit codes: 0 a request was printed, 2 nothing arrived before the
        timeout, 1 error.
status  Prints the queued and taken requests and the connected session in one line.
`;

export interface RequestDeps {
  cwd: string;
  env: Record<string, string | undefined>;
  out: (text: string) => void;
  err: (text: string) => void;
  /** Home folder override (tests). */
  home?: string;
  pollMs?: number;
}

/** How the agent started this command, so the printed `--done` line works the same way. */
export function invokingCommand(env: Record<string, string | undefined>): string {
  return env.npm_command === 'exec' ? 'npx openspec-stargaze' : 'stargaze';
}

/** What `wait` prints for a request: the delivered message plus how to finish it. */
export function waitOutput(request: AgentRequest, command: string, changed = false): string {
  return `${requestMessage(request, changed)}\nThen: ${command} request wait --done ${request.id}\n`;
}

export async function requestCommand(argv: string[], deps: RequestDeps): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        done: { type: 'string' },
        timeout: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    deps.err(`${(error as Error).message}\n\n${REQUEST_USAGE}`);
    return REQUEST_EXIT.error;
  }
  if (parsed.values.help) {
    deps.out(REQUEST_USAGE);
    return 0;
  }
  const [action, ...rest] = parsed.positionals;
  if ((action !== 'wait' && action !== 'status') || rest.length > 0) {
    deps.err(REQUEST_USAGE);
    return REQUEST_EXIT.error;
  }
  const root = findOpenSpecRoot(deps.cwd);
  if (!root) {
    deps.err(
      'stargaze: no OpenSpec project found here (no openspec/ folder at or above this folder).\n',
    );
    return REQUEST_EXIT.error;
  }

  if (action === 'status') {
    const requests = readRequests(root);
    const count = (state: AgentRequest['state']) =>
      requests.filter((request) => request.state === state).length;
    const session = readConnection(root, deps.home)
      ? 'a session is connected'
      : 'no session connected';
    deps.out(`${count('queued')} queued, ${count('taken')} taken; ${session}.\n`);
    return 0;
  }

  let timeoutMs: number | null = null;
  if (parsed.values.timeout !== undefined) {
    timeoutMs = parseDuration(parsed.values.timeout);
    if (timeoutMs === null) {
      deps.err(
        `stargaze: "${parsed.values.timeout}" is not a duration; use a value such as 90s or 10m.\n`,
      );
      return REQUEST_EXIT.error;
    }
  }
  if (parsed.values.done !== undefined) {
    const id = Number(parsed.values.done);
    if (!Number.isInteger(id) || !finishRequest(root, id)) {
      deps.err(`stargaze: request ${parsed.values.done} is not taken; nothing recorded.\n`);
      return REQUEST_EXIT.error;
    }
  }
  return wait(root, timeoutMs, deps);
}

function wait(root: string, timeoutMs: number | null, deps: RequestDeps): Promise<number> {
  const command = invokingCommand(deps.env);
  const dir = requestsDir(root);
  mkdirSync(dir, { recursive: true });
  const marker = waitingMarker(root, process.pid);
  writeFileSync(
    marker,
    `${JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() })}\n`,
  );

  return new Promise<number>((resolve) => {
    let watcher: FSWatcher | undefined;
    let done = false;
    const finish = (code: number, text: string) => {
      done = true;
      clearInterval(poll);
      if (timer) clearTimeout(timer);
      watcher?.close();
      process.off('SIGINT', interrupted);
      process.off('SIGTERM', interrupted);
      rmSync(marker, { force: true });
      deps.out(text);
      resolve(code);
    };
    const interrupted = () => {
      rmSync(marker, { force: true });
      process.exit(130);
    };
    const check = () => {
      if (done) return;
      for (const request of queuedRequests(root)) {
        // Delegated requests go to their lanes only; claiming refuses them.
        const taken = claimRequest(root, request.id);
        if (taken) {
          finish(REQUEST_EXIT.request, waitOutput(taken, command, planChanged(root, taken)));
          return;
        }
      }
    };
    process.once('SIGINT', interrupted);
    process.once('SIGTERM', interrupted);
    const poll = setInterval(check, deps.pollMs ?? POLL_MS);
    const timer =
      timeoutMs === null
        ? undefined
        : setTimeout(
            () =>
              finish(
                REQUEST_EXIT.timeout,
                'No request arrived; run the same command again to keep waiting.\n',
              ),
            timeoutMs,
          );
    try {
      watcher = watch(dir, () => check());
      watcher.on('error', () => watcher?.close());
    } catch {
      // No watching on this file system: the poll still sees new requests.
    }
    check();
  });
}
