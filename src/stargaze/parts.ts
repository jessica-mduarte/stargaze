import { discoverChanges } from '../core/changes.js';
import { resolveChangeSchema } from '../core/change-schema.js';
import { loadProjectConfig } from '../core/config.js';
import { readChangeTasks, type Task } from '../core/tasks.js';
import { leftOf, openUpTo, type PlannedPart, partsOf } from './delegation.js';
import {
  type AgentRequest,
  canPause,
  MAX_TEXT,
  type PauseReason,
  readRequest,
  readRequests,
  updateRequest,
} from './requests.js';
import { planHashes, samePlan } from './reviews.js';

/*
 * How an implement request moves on once a lane's turn for it ends: it pauses when the turn did
 * not end well or left tasks open (add-design-handoff D1), and is done when nothing is left. A
 * delegated one is queued again between its parts (add-task-delegation D1, D3, D4).
 * The tasks are read from disk each time: the dashboard's own copy may lag behind the agent.
 */

/** An active change and its schema, as they are on disk now. */
function readChange(root: string, change: string | null) {
  const location = discoverChanges(root).active.find((candidate) => candidate.id === change);
  if (!location) return null;
  const { schema } = resolveChangeSchema(location, root, loadProjectConfig(root).config.schema);
  return { location, schema };
}

/** The tasks of an active change as they are now, or null when they cannot be read. */
export function readTasks(root: string, change: string | null): Task[] | null {
  const found = readChange(root, change);
  if (!found) return null;
  const { location, schema } = found;
  const { tasks, warnings } = readChangeTasks(schema, location.dir, location.path);
  // No task at all is a file being written or moved, not finished work.
  return warnings.length > 0 || tasks.length === 0 ? null : tasks;
}

function readPlan(root: string, change: string | null): Record<string, string> | undefined {
  const found = readChange(root, change);
  return found?.schema ? planHashes(found.location.dir, found.schema.artifacts) : undefined;
}

/** Whether the plan files changed since the request paused; false when that cannot be told. */
export function planChanged(root: string, request: AgentRequest): boolean {
  const now = request.planAtPause && readPlan(root, request.change);
  return now ? !samePlan(request.planAtPause!, now) : false;
}

/** What a delegated request does next: a part, nothing more, or null when it cannot be told. */
export function nextPart(root: string, request: AgentRequest): PlannedPart | 'done' | null {
  const { delegate, section } = request.options;
  const tasks = readTasks(root, request.change);
  if (!delegate || !tasks) return null;
  const next = partsOf(tasks, delegate, section)[0];
  if (!next) return 'done';
  return next.unclear.length > 0 ? null : next;
}

function pause(root: string, request: AgentRequest, reason: PauseReason, message?: string) {
  return updateRequest(root, request.id, {
    state: 'paused',
    pause: reason,
    ...(message ? { pauseMessage: message.slice(0, MAX_TEXT) } : {}),
    // Kept when it pauses again before it was sent: the plan the agent knows is the older one.
    planAtPause: request.planAtPause ?? readPlan(root, request.change),
  });
}

/**
 * Puts an implement request in the queue for what is left of it, or finishes it, or pauses it
 * when that cannot be told.
 */
export function queueNext(root: string, request: AgentRequest, now = new Date()) {
  let next: unknown;
  if (request.options.delegate) next = nextPart(root, request);
  else {
    const tasks = readTasks(root, request.change);
    next = tasks && (openUpTo(tasks, request.options.section).length > 0 ? 'more' : 'done');
  }
  if (next === null) return pause(root, request, 'unclear');
  const idle = { part: undefined, pause: undefined };
  if (next === 'done') {
    const finishedAt = now.toISOString();
    const spent = { pauseMessage: undefined, planAtPause: undefined, discussion: undefined };
    return updateRequest(root, request.id, { ...idle, ...spent, state: 'done', finishedAt });
  }
  return updateRequest(root, request.id, { ...idle, state: 'queued' });
}

/** What is open of the work of the turn that ended; null when it cannot be told. */
function openAfterTurn(root: string, { change, options, part }: AgentRequest): string[] | null {
  const tasks = readTasks(root, change);
  if (!tasks) return null;
  if (!options.delegate) return openUpTo(tasks, options.section);
  return part ? leftOf(tasks, part) : openUpTo(tasks, options.section);
}

/**
 * A lane's turn for an implement request ended, or its session did; `message` is the agent's
 * last one. Nothing when the request is not being worked on.
 */
export function endPart(
  root: string,
  id: number,
  outcome: 'done' | 'stopped' | 'failed' | 'restarted',
  message?: string,
): AgentRequest | null {
  const request = readRequest(root, id);
  if (request?.state !== 'sent' || !canPause(request)) return null;
  if (outcome !== 'done') return pause(root, request, outcome, message);
  const left = openAfterTurn(root, request);
  if (!left) return pause(root, request, 'unclear', message);
  if (left.length > 0) return pause(root, request, 'unfinished', message);
  return queueNext(root, request);
}

/** Continues a paused request with what is unfinished by now; null when it is not paused. */
export function continueRequest(root: string, id: number): AgentRequest | null {
  const request = readRequest(root, id);
  return request?.state === 'paused' ? queueNext(root, request) : null;
}

/** Pauses the implement requests that were running when the dashboard server ended. */
export function pauseInterrupted(root: string): void {
  for (const { id, state } of readRequests(root)) {
    if (state === 'sent') endPart(root, id, 'restarted');
  }
}

/** Unfinished delegated requests that still have work for the lane. */
export function delegatedTo(root: string, lane: string): AgentRequest[] {
  return readRequests(root).filter(({ state, change, options: { delegate, section } }) => {
    if (!delegate || !['queued', 'sent', 'paused'].includes(state)) return false;
    const tasks = readTasks(root, change);
    if (tasks) return partsOf(tasks, delegate, section).some((part) => part.lane === lane);
    const { sections = {}, tasks: single = {} } = delegate;
    return [delegate.lane, ...Object.values(sections), ...Object.values(single)].includes(lane);
  });
}
