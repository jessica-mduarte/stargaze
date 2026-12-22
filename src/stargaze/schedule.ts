import type { AgentRequest, Reservation } from './requests.js';

/*
 * The one rule for what may run together (add-agent-lanes D3–D5). It decides which queued
 * requests start, and in which lane, and why each of the others waits: the dispatcher and the
 * request list use the same answer. No side effects: it reads and writes nothing.
 */

/** Why a queued request cannot start yet. */
export type WaitingReason =
  /** Every lane is working, on `requests` unless on a typed message or still starting. */
  | { reason: 'no-lane'; requests: number[] }
  /** `request` comes first and changes the project code too. */
  | { reason: 'code-running'; request: number }
  /** `request` comes first and needs the same change folder, or one needs the whole project. */
  | { reason: 'scope-conflict'; request: number; change: string | null }
  | { reason: 'no-agent' };

export type Decision = { start: string } | { waiting: WaitingReason };

type Reserving = Pick<AgentRequest, 'id' | 'scope'>;

export interface LaneState {
  id: string;
  /** Its session can start on a request now. */
  free: boolean;
  /** The request its session works on. */
  requestId: number | undefined;
}

/**
 * What both requests need, or null when they can run together. The whole project conflicts with
 * everything, even with a request that reserves nothing.
 */
export function conflict(a: Reserving, b: Reserving): Reservation | null {
  if (a.scope.includes('project') || b.scope.includes('project')) return 'project';
  return a.scope.find((item) => b.scope.includes(item)) ?? null;
}

/**
 * Walks the queue in its order. A request starts in the first free lane when it conflicts
 * neither with a running request nor with one ahead of it, so it never overtakes a request it
 * conflicts with. A conflict is given before a missing lane: another lane would not help.
 */
export function schedule(
  queue: readonly Reserving[],
  running: readonly Reserving[],
  lanes: readonly LaneState[],
): Map<number, Decision> {
  const free = lanes.filter((lane) => lane.free).map((lane) => lane.id);
  const working = lanes.flatMap((lane) => lane.requestId ?? []);
  const first = [...running];
  const decisions = new Map<number, Decision>();
  for (const request of queue) {
    decisions.set(request.id, decide(request));
    first.push(request);
  }
  return decisions;

  function decide(request: Reserving): Decision {
    for (const other of first) {
      const shared = conflict(request, other);
      if (shared) return { waiting: conflictReason(other.id, shared) };
    }
    const lane = free.shift();
    if (lane !== undefined) return { start: lane };
    return { waiting: { reason: 'no-lane', requests: working } };
  }
}

function conflictReason(request: number, shared: Reservation): WaitingReason {
  if (shared === 'code') return { reason: 'code-running', request };
  const change = shared === 'project' ? null : shared.slice('change:'.length);
  return { reason: 'scope-conflict', request, change };
}
