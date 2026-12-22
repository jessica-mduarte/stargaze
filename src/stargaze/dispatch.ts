import { rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readConnection } from './connection.js';
import { deliver, requestMessage, sessionMessage } from './inbox.js';
import {
  completeSent,
  isAgentWaiting,
  markSent,
  queuedRequests,
  readRequests,
  requestsDir,
} from './requests.js';
import { type Decision, schedule, type WaitingReason } from './schedule.js';
import type { SessionEvent } from './session.js';

/*
 * Sends queued requests, in the user's order: to the lanes when one has a running session,
 * otherwise into the connected terminal session's inbox. A lane gets one request at a time,
 * when it is free and the rule in ./schedule.ts allows it; the others stay queued, where they
 * can be cancelled and outlive the sessions. Used whenever something could let a request start,
 * and by `stargaze connect` for requests queued before it.
 * Nothing is sent while a `stargaze request wait` process serves the queue, so a request
 * reaches exactly one agent. Deliveries in this process run one at a time, with a short gap,
 * because Claude Code refuses rapid bursts from one sender.
 */

export const DELIVERY_GAP_MS = 500;

/** The part of a dashboard session that delivery uses. */
export interface SessionTarget {
  /** The session runs, so the queue is held for it. */
  readonly accepting: boolean;
  /** It can start on a request now. */
  readonly free: boolean;
  /** The request it is working on. */
  readonly requestId: number | undefined;
  send(text: string, requestId?: number): void;
}

/** A lane and its session. */
export interface LaneTarget {
  id: string;
  session: SessionTarget;
}

/** What to do with each queued request, for lanes of which at least one session runs. */
function decisions(root: string, lanes: readonly LaneTarget[]): Map<number, Decision> {
  const requests = readRequests(root);
  const taken = requests.filter((request) => request.state === 'taken');
  // A request file deleted while its agent works says no longer what it needs: nothing else runs.
  const working = lanes.flatMap(({ session: { requestId } }) =>
    requestId === undefined
      ? []
      : (requests.find((request) => request.id === requestId) ?? {
          id: requestId,
          scope: ['project' as const],
        }),
  );
  return schedule(
    queuedRequests(root),
    [...working, ...taken],
    lanes.map(({ id, session }) => ({ id, free: session.free, requestId: session.requestId })),
  );
}

const running = (lanes: readonly LaneTarget[]) => lanes.filter((lane) => lane.session.accepting);

/**
 * Why each queued request waits; one that is about to be delivered is not in the map. Computed
 * when asked, never stored: a stored reason would be wrong once the server stops.
 */
export async function waitingReasons(
  root: string,
  lanes: readonly LaneTarget[],
  terminalConnected: () => Promise<boolean>,
): Promise<Map<number, WaitingReason>> {
  const reasons = new Map<number, WaitingReason>();
  if (isAgentWaiting(root)) return reasons;
  const active = running(lanes);
  if (active.length > 0) {
    for (const [id, decision] of decisions(root, active)) {
      if ('waiting' in decision) reasons.set(id, decision.waiting);
    }
    return reasons;
  }
  if (await terminalConnected()) return reasons;
  const requests = readRequests(root);
  const taken = requests.filter((request) => request.state === 'taken').map(({ id }) => id);
  const reason: WaitingReason =
    taken.length > 0 ? { reason: 'no-lane', requests: taken } : { reason: 'no-agent' };
  for (const { id, state } of requests) if (state === 'queued') reasons.set(id, reason);
  return reasons;
}

let chain: Promise<unknown> = Promise.resolve();

/** Delivers what is queued; resolves with the ids that were sent. */
export function deliverQueued(
  root: string,
  home?: string,
  gapMs = DELIVERY_GAP_MS,
  lanes: readonly LaneTarget[] = [],
): Promise<number[]> {
  const run = chain.then(() => deliverNow(root, home, gapMs, lanes));
  chain = run.catch(() => {});
  return run;
}

async function deliverNow(
  root: string,
  home: string | undefined,
  gapMs: number,
  lanes: readonly LaneTarget[],
): Promise<number[]> {
  const sent: number[] = [];
  if (isAgentWaiting(root)) return sent;
  const active = running(lanes);
  if (active.length > 0) {
    for (const [id, decision] of decisions(root, active)) {
      if (!('start' in decision)) continue;
      const lane = active.find((candidate) => candidate.id === decision.start)!;
      // Marked first: if the file cannot be written, nothing is sent and nothing is sent twice.
      const request = markSent(root, id, new Date(), lane.id);
      if (!request) continue;
      lane.session.send(sessionMessage(request), id);
      sent.push(id);
    }
    return sent;
  }
  const connection = readConnection(root, home);
  if (!connection) return sent;
  for (const request of queuedRequests(root)) {
    if (sent.length > 0) await new Promise((resolve) => setTimeout(resolve, gapMs));
    if (!(await deliver(connection, requestMessage(request)))) break;
    markSent(root, request.id);
    sent.push(request.id);
  }
  return sent;
}

/**
 * The project-side trace of a connection, without the token: it lets the dashboard's file
 * watcher notice a connect or disconnect. The connection itself stays in the home folder.
 */
export function sessionMarker(root: string): string {
  return join(requestsDir(root), 'session.json');
}

export function writeSessionMarker(root: string, now = new Date()): void {
  mkdirSync(requestsDir(root), { recursive: true });
  writeFileSync(sessionMarker(root), `${JSON.stringify({ connectedAt: now.toISOString() })}\n`);
}

export function removeSessionMarker(root: string): void {
  rmSync(sessionMarker(root), { force: true });
}

/**
 * Marks each request sent to a dashboard session done when the turn it started ends.
 * Returns the function that stops listening.
 */
export function completeSessionRequests(
  root: string,
  subscribe: (listener: (event: SessionEvent) => void) => () => void,
): () => void {
  return subscribe((event) => {
    if (
      event.type === 'entry' &&
      event.entry.kind === 'turn' &&
      event.entry.requestId !== undefined
    )
      completeSent(root, event.entry.requestId);
  });
}
