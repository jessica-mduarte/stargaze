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
import type { SessionEvent } from './session.js';

/*
 * Sends queued requests, in the user's order: to the dashboard session when one runs, otherwise into
 * the connected terminal session's inbox. The dashboard session gets one request at a time,
 * when it is free; the others stay queued, where they can be cancelled and outlive the session.
 * Used when the dashboard creates or resends a request, when its session becomes ready, and by
 * `stargaze connect` for requests queued before it.
 * Nothing is sent while a `stargaze request wait` process serves the queue, so a request
 * reaches exactly one agent. Deliveries in this process run one at a time, with a short gap,
 * because Claude Code refuses rapid bursts from one sender.
 */

export const DELIVERY_GAP_MS = 500;

/** The part of the dashboard session that delivery uses. */
export interface SessionTarget {
  /** The session runs, so the queue is held for it. */
  readonly accepting: boolean;
  /** It can start on a request now. */
  readonly free: boolean;
  /** The request it is working on. */
  readonly requestId: number | undefined;
  send(text: string, requestId?: number): void;
}

/** Why a queued request cannot start yet. */
export type WaitingReason =
  /** The agent is working, on `request` unless it is a typed message or still starting. */
  { reason: 'agent-busy'; request?: number } | { reason: 'no-agent' };

/**
 * Why the queue is not moving; null when the next request is about to be delivered. Computed
 * when asked, never stored: a stored reason would be wrong once the server stops.
 */
export async function waitingReason(
  root: string,
  session: SessionTarget | undefined,
  terminalConnected: () => Promise<boolean>,
): Promise<WaitingReason | null> {
  if (isAgentWaiting(root)) return null;
  const busy = (request?: number): WaitingReason => ({
    reason: 'agent-busy',
    ...(request !== undefined ? { request } : {}),
  });
  if (session?.accepting) return session.free ? null : busy(session.requestId);
  if (await terminalConnected()) return null;
  const taken = readRequests(root).find((request) => request.state === 'taken');
  return taken ? busy(taken.id) : { reason: 'no-agent' };
}

let chain: Promise<unknown> = Promise.resolve();

/** Delivers what is queued; resolves with the ids that were sent. */
export function deliverQueued(
  root: string,
  home?: string,
  gapMs = DELIVERY_GAP_MS,
  session?: SessionTarget,
): Promise<number[]> {
  const run = chain.then(() => deliverNow(root, home, gapMs, session));
  chain = run.catch(() => {});
  return run;
}

async function deliverNow(
  root: string,
  home: string | undefined,
  gapMs: number,
  session: SessionTarget | undefined,
): Promise<number[]> {
  const sent: number[] = [];
  if (isAgentWaiting(root)) return sent;
  if (session?.accepting) {
    const next = session.free ? queuedRequests(root)[0] : undefined;
    // Marked first: if the file cannot be written, nothing is sent and nothing is sent twice.
    if (next && markSent(root, next.id)) {
      session.send(sessionMessage(next), next.id);
      sent.push(next.id);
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
 * Marks each request sent to the dashboard session done when the turn it started ends.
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
