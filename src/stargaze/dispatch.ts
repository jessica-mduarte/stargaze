import { rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readConnection } from './connection.js';
import { deliver, requestMessage } from './inbox.js';
import { isAgentWaiting, markSent, queuedRequests, requestsDir } from './requests.js';

/*
 * Sends queued requests into the connected session, oldest first. Used when the dashboard
 * creates or resends a request, and by `stargaze connect` for requests queued before it.
 * Nothing is sent while a `stargaze request wait` process serves the queue, so a request
 * reaches exactly one agent. Deliveries in this process run one at a time, with a short gap,
 * because Claude Code refuses rapid bursts from one sender.
 */

export const DELIVERY_GAP_MS = 500;

let chain: Promise<unknown> = Promise.resolve();

/** Delivers what is queued; resolves with the ids that were sent. */
export function deliverQueued(
  root: string,
  home?: string,
  gapMs = DELIVERY_GAP_MS,
): Promise<number[]> {
  const run = chain.then(() => deliverNow(root, home, gapMs));
  chain = run.catch(() => {});
  return run;
}

async function deliverNow(
  root: string,
  home: string | undefined,
  gapMs: number,
): Promise<number[]> {
  const sent: number[] = [];
  if (isAgentWaiting(root)) return sent;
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
