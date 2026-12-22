import { type ModelChoice, sameChoice } from './model-defaults.js';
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
  /**
   * No lane with its model is free. `running` says whether a lane runs it at all; `requests` are
   * what those lanes work on, unless on a typed message or still starting.
   */
  | ({ reason: 'model'; running: boolean; requests: number[] } & ModelChoice)
  /** The lane of its next part works on `requests`, or on a typed message, or still starts. */
  | { reason: 'lane-busy'; lane: string; requests: number[] }
  /** That lane has no running session. */
  | { reason: 'lane-stopped'; lane: string }
  /** That lane is no longer defined. */
  | { reason: 'lane-missing'; lane: string }
  /** It belongs to a conversation of that lane, which has ended. */
  | { reason: 'conversation-ended'; lane: string }
  /** It is delegated to lanes, and a waiting agent serves the queue. */
  | { reason: 'wait-agent' }
  | { reason: 'no-agent' };

export type Decision = { start: string } | { waiting: WaitingReason };

type Reserving = Pick<AgentRequest, 'id' | 'scope'>;
type Queued = Reserving &
  Pick<AgentRequest, 'model'> & {
    /** The only lane it can start in: that of a delegated request's next part. */
    lane?: string | undefined;
  };

export interface LaneState {
  id: string;
  /** Its session can start on a request now. */
  free: boolean;
  /** The request its session works on. */
  requestId: number | undefined;
  /** What its session runs; without a model, the agent's default. */
  runs?: ModelChoice | undefined;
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
 * A request with a model starts only in a lane that runs it; one without leaves such a lane to
 * the queued requests that need it when it can start in another (add-request-models D4).
 * A request bound to a lane starts only there (add-task-delegation D5). `defined` are the ids of
 * the project's lanes, running or not.
 */
export function schedule(
  queue: readonly Queued[],
  running: readonly Reserving[],
  lanes: readonly LaneState[],
  defined: readonly string[] = [],
): Map<number, Decision> {
  const free = lanes.filter((lane) => lane.free);
  const working = lanes.flatMap((lane) => lane.requestId ?? []);
  const first = [...running];
  const decisions = new Map<number, Decision>();
  for (const request of queue) {
    decisions.set(request.id, decide(request));
    first.push(request);
  }
  return decisions;

  /** The free lane for the request, no longer free after this. */
  function take({ model, lane: bound }: Queued): string | undefined {
    const index =
      bound !== undefined
        ? free.findIndex((lane) => lane.id === bound)
        : model
          ? free.findIndex((lane) => runs(lane, model))
          : Math.max(0, free.findIndex(isSpare));
    return index < 0 ? undefined : free.splice(index, 1)[0]?.id;
  }

  /** Whether the free lanes like this one outnumber the queued requests that need them. */
  function isSpare({ runs: choice }: LaneState): boolean {
    if (!choice) return true;
    const alike = free.filter((lane) => runs(lane, choice)).length;
    const needed = queue.filter(({ id, model }) => {
      const decision = decisions.get(id);
      return model && sameChoice(model, choice) && !(decision && 'start' in decision);
    }).length;
    return alike > needed;
  }

  function decide(request: Queued): Decision {
    for (const other of first) {
      const shared = conflict(request, other);
      if (shared) return { waiting: conflictReason(other.id, shared) };
    }
    const lane = take(request);
    if (lane !== undefined) return { start: lane };
    const { model, lane: bound } = request;
    if (bound !== undefined) {
      const running = lanes.find((candidate) => candidate.id === bound);
      if (running) {
        const requests = running.requestId === undefined ? [] : [running.requestId];
        return { waiting: { reason: 'lane-busy', lane: bound, requests } };
      }
      const reason = defined.includes(bound) ? 'lane-stopped' : 'lane-missing';
      return { waiting: { reason, lane: bound } };
    }
    if (model) {
      const same = lanes.filter((candidate) => runs(candidate, model));
      const requests = same.flatMap((candidate) => candidate.requestId ?? []);
      return { waiting: { reason: 'model', ...model, running: same.length > 0, requests } };
    }
    return { waiting: { reason: 'no-lane', requests: working } };
  }
}

const runs = (lane: LaneState, choice: ModelChoice) =>
  lane.runs !== undefined && sameChoice(lane.runs, choice);

function conflictReason(request: number, shared: Reservation): WaitingReason {
  if (shared === 'code') return { reason: 'code-running', request };
  const change = shared === 'project' ? null : shared.slice('change:'.length);
  return { reason: 'scope-conflict', request, change };
}
