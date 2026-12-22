import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { OPENSPEC_DIR } from '../core/root.js';
import { isProcessAlive } from '../cli/record.js';
import type { Delegation, Part } from './delegation.js';
import { asModelChoice, type ModelChoice } from './model-defaults.js';

/*
 * The request store: one JSON file per request in `openspec/.stargaze/requests/`. A request
 * is what the user asked the agent for from the dashboard. It is delivered into a connected
 * Claude Code session (`sent`), or taken by `stargaze request wait` (`taken`, then `done`).
 * Nothing is written until the first request is created.
 */

export const REQUEST_KINDS = [
  'propose',
  'explore',
  'revise',
  'implement',
  'verify',
  'archive',
  'other',
  'onboard',
] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export type RequestState = 'queued' | 'sent' | 'taken' | 'paused' | 'done' | 'cancelled';

/**
 * Why a delegated request paused (add-task-delegation D4): its part has open tasks, its turn was
 * stopped or failed, the dashboard stopped meanwhile, or the next tasks cannot be worked out.
 */
export type PauseReason = 'unfinished' | 'stopped' | 'failed' | 'restarted' | 'unclear';

/**
 * One thing a request needs for itself while it runs (add-agent-lanes D3): the whole project,
 * the project's code, or one change's folder.
 */
export type Reservation = 'project' | 'code' | `change:${string}`;

/** What a request of this kind reserves; nothing when it can run beside any other. */
export function requestScope(kind: RequestKind, change: string | null): Reservation[] {
  const folder: Reservation[] = change === null ? [] : [`change:${change}`];
  switch (kind) {
    case 'archive':
    case 'onboard':
      return ['project'];
    case 'implement':
    case 'other':
      return ['code', ...folder];
    case 'explore':
    case 'revise':
    case 'verify':
      return folder;
    case 'propose':
      return []; // Its change does not exist yet.
  }
}

const isScope = (value: unknown): value is Reservation[] =>
  Array.isArray(value) &&
  value.every(
    (item) =>
      item === 'project' ||
      item === 'code' ||
      (typeof item === 'string' && item.startsWith('change:')),
  );

export interface AgentRequest {
  id: number;
  kind: RequestKind;
  /** The change it is about; null for a new change or a general question. */
  change: string | null;
  text: string;
  /** `delegate` makes it a delegated request: it runs in parts, each in the lane chosen for it. */
  options: { section?: string; delegate?: Delegation };
  state: RequestState;
  /** Place in the queue, lowest first: the id until the user moves it. May be a fraction. */
  order: number;
  /** What it reserves while it runs. */
  scope: Reservation[];
  /** The model it must run on; absent for any free lane (add-request-models D2). */
  model?: ModelChoice;
  /** What the agent called that model when the request was sent, with its version: "Opus 5.6". */
  modelName?: string;
  /** The lane it was sent to; absent for a terminal session or a `wait` agent. */
  lane?: string;
  /** The part of a delegated request its lane works on, or that it paused at. */
  part?: Part;
  /** Why it is paused. */
  pause?: PauseReason;
  /** The agent's last message of the turn that paused it (add-design-handoff D2). */
  pauseMessage?: string;
  /** The plan files' hashes when it paused, until it is sent again (add-design-handoff D7). */
  planAtPause?: Record<string, string>;
  /** The discussion the user started about a paused request (add-design-handoff D3). */
  discussion?: Discussion;
  /** The only conversation it can be sent to (add-design-handoff D5). */
  bound?: Conversation;
  createdAt: string;
  sentAt?: string;
  takenAt?: string;
  finishedAt?: string;
}

/** One agent session of a lane; `session` tells it from the lane's earlier and later ones. */
export interface Conversation {
  lane: string;
  session: string;
}

/** A discussion's explore request; the conversation is filled in when a lane gets it. */
export interface Discussion extends Partial<Conversation> {
  request: number;
}

/** The longest text of a request, and of the message saved with a pause. */
export const MAX_TEXT = 20_000;

export interface NewRequest {
  kind: RequestKind;
  change: string | null;
  text: string;
  options?: AgentRequest['options'];
  model?: ModelChoice;
  modelName?: string;
  bound?: Conversation;
}

/** Finished requests kept when a new one is created; older ones are deleted. */
export const KEEP_FINISHED = 50;

const FINISHED: readonly RequestState[] = ['sent', 'done', 'cancelled'];

/**
 * Whether the end of its turn decides what becomes of it: an implement request that a lane runs
 * can pause (add-design-handoff D1). Stargaze does not see the turns of other agents.
 */
export const canPause = ({ kind, lane, options }: AgentRequest) =>
  kind === 'implement' && (lane !== undefined || options.delegate !== undefined);

/** A request that may still pause is not finished, even once sent. */
const isFinished = (request: AgentRequest) =>
  FINISHED.includes(request.state) && !(request.state === 'sent' && canPause(request));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isLanes = (value: unknown) =>
  value === undefined ||
  (isRecord(value) && Object.values(value).every((lane) => typeof lane === 'string'));

const isConversation = (value: unknown): value is Conversation =>
  isRecord(value) && typeof value.lane === 'string' && typeof value.session === 'string';

/** Whether a request file's delegation can be used. */
const isDelegation = (value: unknown): value is Delegation =>
  isRecord(value) &&
  typeof value.lane === 'string' &&
  isLanes(value.sections) &&
  isLanes(value.tasks);

export function requestsDir(root: string): string {
  return join(root, OPENSPEC_DIR, '.stargaze', 'requests');
}

const fileOf = (root: string, id: number) => join(requestsDir(root), `${id}.json`);
const lockOf = (root: string, id: number) => join(requestsDir(root), `${id}.lock`);

/** Every readable request, by id. Files being written right now are skipped. */
export function readRequests(root: string): AgentRequest[] {
  let names: string[];
  try {
    names = readdirSync(requestsDir(root));
  } catch {
    return [];
  }
  const requests: AgentRequest[] = [];
  for (const name of names) {
    if (!/^\d+\.json$/.test(name)) continue;
    const request = readOne(join(requestsDir(root), name));
    if (request) requests.push(request);
  }
  return requests.sort((a, b) => a.id - b.id);
}

export function readRequest(root: string, id: number): AgentRequest | null {
  return readOne(fileOf(root, id));
}

function readOne(path: string): AgentRequest | null {
  try {
    const value = JSON.parse(readFileSync(path, 'utf8')) as Partial<AgentRequest>;
    if (
      Number.isInteger(value.id) &&
      REQUEST_KINDS.includes(value.kind as RequestKind) &&
      typeof value.text === 'string' &&
      typeof value.state === 'string'
    ) {
      const request = { options: {}, change: null, order: value.id, ...value } as AgentRequest;
      // Files from before the queue could be reordered have no order, and older ones no scope.
      if (!isScope(value.scope)) request.scope = requestScope(request.kind, request.change);
      const model = asModelChoice(value.model);
      if (model) request.model = model;
      else delete request.model;
      // Without its lanes it is no longer what the user sent, so it is not sent to any agent.
      const { delegate } = request.options;
      if (delegate !== undefined && !isDelegation(delegate)) return null;
      // Nor without its conversation.
      if (value.bound !== undefined && !isConversation(value.bound)) return null;
      return request;
    }
  } catch {
    // Missing, or created but not written yet.
  }
  return null;
}

/** Writes a request atomically: a temporary file renamed over the target. */
export function writeRequest(root: string, request: AgentRequest): void {
  const target = fileOf(root, request.id);
  const temporary = `${target}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(request, null, 2)}\n`);
  try {
    renameWithRetry(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * On Windows a rename over a file that another process (a reader, an indexer, an antivirus)
 * has open for a moment fails with EPERM, EACCES or EBUSY. Retries briefly before giving up.
 */
function renameWithRetry(from: string, to: string): void {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 10 || (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY')) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * (attempt + 1));
    }
  }
}

/** Highest id among the request files, including ones not readable yet. */
function highestId(root: string): number {
  let highest = 0;
  for (const name of readdirSync(requestsDir(root))) {
    const match = /^(\d+)\.json$/.exec(name);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest;
}

/**
 * Creates a queued request with the next id. The id is reserved with an exclusive create,
 * so two writers never share one; on a collision the next id is tried. Then prunes.
 */
export function createRequest(root: string, input: NewRequest, now = new Date()): AgentRequest {
  mkdirSync(requestsDir(root), { recursive: true });
  let id = highestId(root) + 1;
  for (;;) {
    try {
      closeSync(openSync(fileOf(root, id), 'wx'));
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      id++;
    }
  }
  const request: AgentRequest = {
    id,
    kind: input.kind,
    change: input.change,
    text: input.text,
    options: input.options ?? {},
    state: 'queued',
    order: id,
    scope: requestScope(input.kind, input.change),
    ...(input.model ? { model: input.model } : {}),
    ...(input.modelName ? { modelName: input.modelName } : {}),
    ...(input.bound ? { bound: input.bound } : {}),
    createdAt: now.toISOString(),
  };
  writeRequest(root, request);
  pruneRequests(root);
  return request;
}

/** Rewrites a request with new fields; returns it, or null when it does not exist. */
export function updateRequest(
  root: string,
  id: number,
  patch: Partial<Omit<AgentRequest, 'id'>>,
): AgentRequest | null {
  const current = readRequest(root, id);
  if (!current) return null;
  const next = { ...current, ...patch };
  writeRequest(root, next);
  return next;
}

/**
 * Claims a queued request for one agent: only the process that creates `<id>.lock` wins.
 * Returns the taken request, or null when it was not queued, is for a lane only, or another
 * claimer won.
 */
export function claimRequest(root: string, id: number, now = new Date()): AgentRequest | null {
  const request = readRequest(root, id);
  if (request?.state !== 'queued' || request.options.delegate || request.bound) return null;
  try {
    closeSync(openSync(lockOf(root, id), 'wx'));
  } catch {
    return null;
  }
  return updateRequest(root, id, { state: 'taken', takenAt: now.toISOString() });
}

/** Marks a request delivered: to a lane's session, or into a terminal session's inbox. */
export function markSent(
  root: string,
  id: number,
  now = new Date(),
  lane?: string,
  part?: Part,
): AgentRequest | null {
  return updateRequest(root, id, {
    state: 'sent',
    sentAt: now.toISOString(),
    // Also cleared: a terminal session must not leave it with the lane of an earlier turn.
    lane,
    ...(part ? { part } : {}),
    // What was saved with a pause is of no use once it runs again.
    pauseMessage: undefined,
    planAtPause: undefined,
    discussion: undefined,
  });
}

/** Marks a taken request done; null when it is not taken. */
export function finishRequest(root: string, id: number, now = new Date()): AgentRequest | null {
  if (readRequest(root, id)?.state !== 'taken') return null;
  rmSync(lockOf(root, id), { force: true });
  return updateRequest(root, id, { state: 'done', finishedAt: now.toISOString() });
}

/** Marks a request sent to the dashboard session done when its turn ends; null otherwise. */
export function completeSent(root: string, id: number, now = new Date()): AgentRequest | null {
  if (readRequest(root, id)?.state !== 'sent') return null;
  return updateRequest(root, id, { state: 'done', finishedAt: now.toISOString() });
}

/**
 * Cancels a request that is queued, paused, or taken by a `wait` agent; null in any other state. The
 * agent of a taken one is not told: its later `--done` finds the request is not taken.
 */
export function cancelRequest(root: string, id: number, now = new Date()): AgentRequest | null {
  const state = readRequest(root, id)?.state;
  if (state !== 'queued' && state !== 'paused' && state !== 'taken') return null;
  rmSync(lockOf(root, id), { force: true });
  return updateRequest(root, id, { state: 'cancelled', finishedAt: now.toISOString() });
}

/** The queued requests in the user's order; those with the same order by id, oldest first. */
export function queuedRequests(root: string): AgentRequest[] {
  return readRequests(root)
    .filter((request) => request.state === 'queued')
    .sort((a, b) => a.order - b.order || a.id - b.id);
}

export const MOVES = ['up', 'down', 'top'] as const;
export type Move = (typeof MOVES)[number];

/**
 * Moves a queued request; null when it is not queued. Only its own file is written: it gets an
 * order between its new neighbors. An order never reaches the next id, so a request created
 * later still goes last.
 */
export function moveRequest(root: string, id: number, move: Move): AgentRequest | null {
  const queue = queuedRequests(root);
  const from = queue.findIndex((request) => request.id === id);
  if (from < 0) return null;
  const others = queue.filter((request) => request.id !== id);
  const to = move === 'top' ? 0 : from + (move === 'up' ? -1 : 1);
  if (to < 0 || to >= queue.length || to === from) return queue[from]!;
  const before = others[to - 1]?.order;
  const after = others[to]?.order ?? highestId(root) + 1;
  return updateRequest(root, id, {
    order: before === undefined ? after - 1 : (before + after) / 2,
  });
}

/** Deletes finished requests beyond the newest `keep`, with their lock files. */
export function pruneRequests(root: string, keep = KEEP_FINISHED): void {
  const finished = readRequests(root).filter(isFinished);
  for (const request of finished.slice(0, Math.max(0, finished.length - keep))) {
    rmSync(fileOf(root, request.id), { force: true });
    rmSync(lockOf(root, request.id), { force: true });
  }
}

/** The file a running `stargaze request wait` keeps while it waits. */
export function waitingMarker(root: string, pid: number): string {
  return join(requestsDir(root), `waiting-${pid}.json`);
}

/** True while a `wait` process for the project is running. */
export function isAgentWaiting(root: string): boolean {
  let names: string[];
  try {
    names = readdirSync(requestsDir(root));
  } catch {
    return false;
  }
  for (const name of names) {
    if (!/^waiting-\d+\.json$/.test(name)) continue;
    try {
      const { pid } = JSON.parse(readFileSync(join(requestsDir(root), name), 'utf8')) as {
        pid: number;
      };
      if (Number.isInteger(pid) && isProcessAlive(pid)) return true;
    } catch {
      // Being written or removed right now.
    }
  }
  return false;
}
