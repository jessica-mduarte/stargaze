import { rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readLanes } from '../core/lanes.js';
import { readConnection } from './connection.js';
import type { Part } from './delegation.js';
import { deliver, partMessage, requestMessage, sessionMessage } from './inbox.js';
import type { ModelChoice } from './model-defaults.js';
import { endPart, nextPart, planChanged, queueNext } from './parts.js';
import {
  type AgentRequest,
  canPause,
  completeSent,
  isAgentWaiting,
  markSent,
  queuedRequests,
  readRequest,
  readRequests,
  requestsDir,
  updateRequest,
} from './requests.js';
import { type Decision, schedule, type WaitingReason } from './schedule.js';
import type { Entry, SessionEvent } from './session.js';

/*
 * Sends queued requests, in the user's order: to the lanes when one has a running session,
 * otherwise into the connected terminal session's inbox. A lane gets one request at a time,
 * when it is free and the rule in ./schedule.ts allows it; the others stay queued, where they
 * can be cancelled and outlive the sessions. Used whenever something could let a request start,
 * and by `stargaze connect` for requests queued before it.
 * Nothing is sent while a `stargaze request wait` process serves the queue, so a request
 * reaches exactly one agent. Deliveries in this process run one at a time, with a short gap,
 * because Claude Code refuses rapid bursts from one sender.
 * A delegated request goes to its lanes only, one part at a time (add-task-delegation D3, D5), and
 * one bound to a conversation only to that one (add-design-handoff D5).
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
  /** Tells this run of the agent from earlier and later ones. */
  readonly conversation?: string | undefined;
  send(text: string, requestId?: number): void;
}

/** A lane and its session. */
export interface LaneTarget {
  id: string;
  /** What the session runs, not what the lanes file says. */
  runs?: ModelChoice | undefined;
  session: SessionTarget;
}

/** The only lane a request can start in: that of its conversation or of its next part. */
function boundLane(root: string, request: AgentRequest): string | undefined {
  if (request.bound) return request.bound.lane;
  if (!request.options.delegate) return undefined;
  const next = nextPart(root, request);
  // Without a next part it finishes or pauses at the next delivery, and starts nowhere.
  return next && next !== 'done' ? next.lane : request.options.delegate.lane;
}

/** What to do with each queued request, for the lanes whose session runs. */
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
  const ended = queuedRequests(root).filter(
    ({ bound }) =>
      bound &&
      !lanes.some(
        ({ id, session }) =>
          id === bound.lane && session.accepting && session.conversation === bound.session,
      ),
  );
  const scheduled = schedule(
    queuedRequests(root)
      // One whose conversation is gone can never start, so it holds nothing back.
      .filter(({ id }) => !ended.some((request) => request.id === id))
      .map((request) => ({ ...request, lane: boundLane(root, request) })),
    [...working, ...taken],
    lanes.map(({ id, runs, session }) => ({
      id,
      runs,
      free: session.free,
      requestId: session.requestId,
    })),
    readLanes(root).lanes.map((lane) => lane.id),
  );
  for (const { id, bound } of ended) {
    scheduled.set(id, { waiting: { reason: 'conversation-ended', lane: bound!.lane } });
  }
  return scheduled;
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
  /** Those that only a lane can take. */
  const laneOnly = queuedRequests(root).filter(
    (request) => request.options.delegate || request.bound,
  );
  if (isAgentWaiting(root)) {
    for (const { id } of laneOnly) reasons.set(id, { reason: 'wait-agent' });
    return reasons;
  }
  const active = running(lanes);
  if (active.length > 0) {
    for (const [id, decision] of decisions(root, active)) {
      if ('waiting' in decision) reasons.set(id, decision.waiting);
    }
    return reasons;
  }
  if (laneOnly.length > 0) {
    // They need their lane, whatever else is connected.
    const all = decisions(root, []);
    for (const { id } of laneOnly) {
      const decision = all.get(id);
      if (decision && 'waiting' in decision) reasons.set(id, decision.waiting);
    }
  }
  if (await terminalConnected()) return reasons;
  const requests = readRequests(root);
  const taken = requests.filter((request) => request.state === 'taken').map(({ id }) => id);
  const reason: WaitingReason =
    taken.length > 0 ? { reason: 'no-lane', requests: taken } : { reason: 'no-agent' };
  for (const { id, state, model } of requests) {
    if (state !== 'queued' || reasons.has(id)) continue;
    // Starting any agent would not help a request that needs one model.
    const needsModel = model && reason.reason === 'no-agent';
    reasons.set(
      id,
      needsModel ? { reason: 'model', ...model, running: false, requests: [] } : reason,
    );
  }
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
    // The tasks may have changed since a delegated request was queued.
    for (const request of queuedRequests(root)) {
      if (!request.options.delegate) continue;
      const next = nextPart(root, request);
      if (next === null || next === 'done') queueNext(root, request);
    }
    for (const [id, decision] of decisions(root, active)) {
      if (!('start' in decision)) continue;
      const lane = active.find((candidate) => candidate.id === decision.start)!;
      // Marked first: if the file cannot be written, nothing is sent and nothing is sent twice.
      const part = partFor(root, id, lane.id);
      if (part === null) continue;
      const changed = changedPlan(root, id);
      const request = markSent(root, id, new Date(), lane.id, part);
      if (!request) continue;
      joinDiscussion(root, id, lane);
      lane.session.send(
        part ? partMessage(request, part, changed) : sessionMessage(request, changed),
        id,
      );
      sent.push(id);
    }
    return sent;
  }
  const connection = readConnection(root, home);
  if (!connection) return sent;
  for (const request of queuedRequests(root)) {
    if (request.options.delegate || request.bound) continue;
    if (sent.length > 0) await new Promise((resolve) => setTimeout(resolve, gapMs));
    const message = requestMessage(request, planChanged(root, request));
    if (!(await deliver(connection, message))) break;
    markSent(root, request.id);
    sent.push(request.id);
  }
  return sent;
}

function changedPlan(root: string, id: number): boolean {
  const request = readRequest(root, id);
  return request !== null && planChanged(root, request);
}

/** Saves, with the paused request it is about, the conversation a discussion went to. */
function joinDiscussion(root: string, id: number, { id: lane, session }: LaneTarget): void {
  for (const { id: paused, discussion } of readRequests(root)) {
    if (discussion?.request !== id || !session.conversation) continue;
    updateRequest(root, paused, {
      discussion: { request: id, lane, session: session.conversation },
    });
  }
}

/** The part to send to the lane; undefined for a request that is not delegated, null for none. */
function partFor(root: string, id: number, lane: string): Part | null | undefined {
  const request = readRequest(root, id);
  if (!request?.options.delegate) return undefined;
  const next = nextPart(root, request);
  // The tasks changed just now: the next delivery decides again.
  if (!next || next === 'done' || next.lane !== lane) return null;
  const { sections, tasks, within } = next;
  return { lane, sections, tasks, within };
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
 * Follows a session: a request sent to it is done when the turn it started ends, except an
 * implement request with work left, which pauses, also when the session ends in the middle of
 * it. A delegated one leads to its next part. Returns the function that stops listening.
 */
export function completeSessionRequests(
  root: string,
  subscribe: (listener: (event: SessionEvent) => void) => () => void,
): () => void {
  /** The request of the turn that runs, and the agent's last message in it. */
  let current: number | undefined;
  let message: Extract<Entry, { kind: 'assistant' }> | undefined;
  return subscribe((event) => {
    if (event.type === 'entry') {
      const { entry } = event;
      if (entry.kind === 'user') {
        current = entry.requestId;
        message = undefined;
      }
      // Kept, not copied: agents that stream add to the entry's text.
      if (entry.kind === 'assistant') message = entry;
      if (entry.kind !== 'turn') return;
      current = undefined;
      const { requestId: id, outcome } = entry;
      if (id === undefined) return;
      const request = readRequest(root, id);
      if (request && canPause(request)) {
        endPart(root, id, outcome === 'error' ? 'failed' : outcome, message?.text);
      } else completeSent(root, id);
    }
    if (event.type !== 'state' || current === undefined) return;
    const { state, reason } = event.snapshot;
    if (state !== 'stopped' && state !== 'ended') return;
    const id = current;
    current = undefined;
    // Only an implement request: the others stay as they are.
    endPart(
      root,
      id,
      state === 'ended' ? 'failed' : reason === 'shutdown' ? 'restarted' : 'stopped',
      message?.text,
    );
  });
}
