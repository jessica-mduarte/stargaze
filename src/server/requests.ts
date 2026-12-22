import { type Lane, readLanes } from '../core/lanes.js';
import type { ChangeModel } from '../core/project.js';
import { isReachable, readConnection } from '../stargaze/connection.js';
import {
  assignable,
  type Delegation,
  delegatedProgress,
  leftOf,
  openUpTo,
} from '../stargaze/delegation.js';
import { continueRequest, nextPart, planChanged, readTasks } from '../stargaze/parts.js';
import {
  canPause,
  MAX_TEXT,
  REQUEST_KINDS,
  isAgentWaiting,
  readRequest,
  cancelRequest,
  createRequest,
  MOVES,
  queuedRequests,
  readRequests,
  updateRequest,
  type AgentRequest,
  type Conversation,
  type Move,
  type NewRequest,
  type RequestKind,
} from '../stargaze/requests.js';
import {
  asModelChoice,
  defaultModel,
  type ModelChoice,
  type ModelDefaults,
  WORK_TYPES,
  type WorkType,
} from '../stargaze/model-defaults.js';
import { waitingReasons, type LaneTarget } from '../stargaze/dispatch.js';
import type { WaitingReason } from '../stargaze/schedule.js';
import { HttpError } from './router.js';

/*
 * The request endpoints' logic: validating what the page sends before the store writes it,
 * and the agent connection state. Delivery itself is `deliverQueued` (src/stargaze/dispatch.ts).
 */

/** Kinds that mean nothing without the user's text. */
const NEEDS_TEXT: readonly RequestKind[] = ['propose', 'explore', 'revise', 'other', 'onboard'];
/** Kinds that are always about one active change. */
/** Kinds that need a change; "other" may be about the project (add-practice-guidance D6). */
const NEEDS_CHANGE: readonly RequestKind[] = ['revise', 'implement', 'verify', 'archive'];

export interface AgentStatus {
  /** A session is connected and its inbox answers. */
  connected: boolean;
  connectedAt: string | null;
  /** A `stargaze request wait` process is serving the queue. */
  waiting: boolean;
}

export async function agentStatus(root: string, home?: string): Promise<AgentStatus> {
  const connection = readConnection(root, home);
  const connected = connection !== null && (await isReachable(connection.address));
  return {
    connected,
    connectedAt: connected ? connection.connectedAt : null,
    waiting: isAgentWaiting(root),
  };
}

/** A request as the page gets it: a queued one that cannot start yet says why. */
export interface ListedRequest extends AgentRequest {
  waiting?: WaitingReason;
  /** Where an unfinished delegated request stands. */
  delegated?: DelegatedStatus;
  /** What a paused request that is not delegated still has open. */
  left?: string[];
  /** A paused request's plan files changed since it paused. */
  planChanged?: boolean;
}

export interface DelegatedStatus {
  /** The tasks it covers, as they are now. */
  completed: number;
  total: number;
  /** The part being worked on, the one it paused at, or the next one. */
  part?: { lane: string; sections: string[]; tasks: string[]; model?: string };
  /** What a paused part still has open: numbers, or the text of a task without one. */
  left?: string[];
}

/**
 * Undefined for a finished request, and while its tasks cannot be read. `modelOf` gives the name
 * of a lane's model when its agent told it already.
 */
function delegatedStatus(
  root: string,
  request: AgentRequest,
  modelOf: (choice: Lane) => string | undefined,
): DelegatedStatus | undefined {
  const { state, options, part } = request;
  if (!options.delegate || !['queued', 'sent', 'paused'].includes(state)) return undefined;
  const tasks = readTasks(root, request.change);
  if (!tasks) return undefined;
  const next = state === 'queued' ? nextPart(root, request) : part;
  const lane = next && next !== 'done' && readLanes(root).lanes.find(({ id }) => id === next.lane);
  const model = lane ? modelOf(lane) : undefined;
  return {
    ...delegatedProgress(tasks, options.section),
    ...(next && next !== 'done'
      ? {
          part: {
            lane: next.lane,
            sections: next.sections,
            tasks: next.tasks,
            ...(model ? { model } : {}),
          },
        }
      : {}),
    ...(state === 'paused' && part ? { left: leftOf(tasks, part) } : {}),
  };
}

export async function listRequests(
  root: string,
  change: string | null,
  lanes: readonly LaneTarget[],
  home?: string,
  modelOf: (lane: Lane) => string | undefined = () => undefined,
): Promise<{ requests: ListedRequest[] }> {
  const all = readRequests(root);
  const requests = (change ? all.filter((request) => request.change === change) : all).map(
    (request): ListedRequest => {
      const delegated = delegatedStatus(root, request, modelOf);
      const listed: ListedRequest = delegated ? { ...request, delegated } : { ...request };
      if (request.state !== 'paused') return listed;
      if (planChanged(root, request)) listed.planChanged = true;
      const tasks = delegated ? null : readTasks(root, request.change);
      if (tasks) listed.left = openUpTo(tasks, request.options.section);
      return listed;
    },
  );
  // Finding out may open the terminal session's inbox, so only when a request waits.
  if (!requests.some((request) => request.state === 'queued')) return { requests };
  const reasons = await waitingReasons(
    root,
    lanes,
    async () => (await agentStatus(root, home)).connected,
  );
  return {
    requests: requests.map((request) => {
      const waiting = request.state === 'queued' ? reasons.get(request.id) : undefined;
      return waiting ? { ...request, waiting } : request;
    }),
  };
}

/** A `{ agent, model? }` from the page. */
function parseModelChoice(value: unknown, field: string): ModelChoice {
  const choice = asModelChoice(value);
  if (!choice) throw new HttpError(400, `${field} must be a known agent and one of its models`);
  return choice;
}

/**
 * The model of a new request: the one in its body, none for `null` (any free lane), or the
 * default for its kind when the body has none (add-request-models D2).
 */
function requestModel(root: string, kind: RequestKind, body: unknown): ModelChoice | undefined {
  const { model } = body as { model?: unknown };
  if (model === undefined) return defaultModel(root, kind);
  return model === null ? undefined : parseModelChoice(model, 'model');
}

/** The body of `POST /api/models/defaults`: some types of work, each with a model or null. */
export function parseModelDefaults(body: unknown): Partial<Record<WorkType, ModelChoice | null>> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be an object');
  }
  const input = body as Record<string, unknown>;
  const change: Partial<Record<WorkType, ModelChoice | null>> = {};
  for (const type of WORK_TYPES) {
    if (input[type] === undefined) continue;
    change[type] = input[type] === null ? null : parseModelChoice(input[type], type);
  }
  if (Object.keys(change).length === 0) {
    throw new HttpError(400, `Give ${WORK_TYPES.map((type) => `"${type}"`).join(' or ')}`);
  }
  return change;
}

/** The defaults, or 409 when their file cannot be used. */
export function usableDefaults(defaults: ModelDefaults): ModelDefaults {
  if (defaults.problem) throw new HttpError(409, `${defaults.problem}. Fix the file first.`);
  return defaults;
}

/**
 * The `delegate` of a new implement request: lanes of the project, and sections and tasks that can
 * be given to one (add-task-delegation). Undefined when the request is not delegated.
 */
function parseDelegation(
  root: string,
  input: Record<string, unknown>,
  change: ChangeModel | null,
): Delegation | undefined {
  if (input.delegate === undefined || input.delegate === null) return undefined;
  if (input.kind !== 'implement') {
    throw new HttpError(400, 'Only implement requests can be delegated');
  }
  if (input.model !== undefined && input.model !== null) {
    throw new HttpError(400, 'A delegated request takes the models of its lanes');
  }
  const { defined, lanes } = readLanes(root);
  if (!defined || lanes.length < 2) throw new HttpError(409, 'Delegating needs two or more lanes');
  const offered = assignable(change!.tasks);
  if ('problem' in offered) throw new HttpError(409, offered.problem);

  const lane = (value: unknown): string => {
    const known = lanes.find((candidate) => candidate.id === value);
    if (!known) throw new HttpError(400, `No lane named "${String(value)}"`);
    return known.id;
  };
  const assigned = (field: 'sections' | 'tasks', names: (string | null)[]) => {
    const value = (input.delegate as Record<string, unknown>)[field] ?? {};
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw new HttpError(400, `delegate.${field} must be an object`);
    }
    const entries = Object.entries(value).map(([name, id]) => {
      if (names.includes(name)) return [name, lane(id)] as const;
      const what = field === 'sections' ? 'Section' : 'Task';
      throw new HttpError(400, `${what} "${name}" cannot be given to a lane`);
    });
    return entries.length > 0 ? { [field]: Object.fromEntries(entries) } : {};
  };
  const { sections } = offered;
  return {
    lane: lane((input.delegate as Record<string, unknown>).lane),
    ...assigned(
      'sections',
      sections.filter((section) => section.assignable).map((section) => section.heading),
    ),
    ...assigned(
      'tasks',
      sections.flatMap((section) => section.tasks.map((task) => task.number)),
    ),
  };
}

/** Validates a new request from the page; `findChange` throws 404 for an unknown change. */
export function parseNewRequest(
  root: string,
  body: unknown,
  findChange: (id: string) => ChangeModel,
): NewRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be an object');
  }
  const input = body as Record<string, unknown>;
  const kind = input.kind as RequestKind;
  if (!REQUEST_KINDS.includes(kind)) {
    throw new HttpError(400, `kind must be one of: ${REQUEST_KINDS.join(', ')}`);
  }
  if (input.text !== undefined && typeof input.text !== 'string') {
    throw new HttpError(400, 'text must be a string');
  }
  const text = ((input.text as string | undefined) ?? '').trim();
  if (text.length > MAX_TEXT)
    throw new HttpError(400, `text is longer than ${MAX_TEXT} characters`);
  if (NEEDS_TEXT.includes(kind) && !text) {
    throw new HttpError(400, 'Write what you want the agent to do');
  }

  let change: ChangeModel | null = null;
  if (input.change !== undefined && input.change !== null) {
    if (typeof input.change !== 'string') throw new HttpError(400, 'change must be a string');
    if (kind === 'propose') throw new HttpError(400, 'A propose request starts a new change');
    if (kind === 'onboard') throw new HttpError(400, 'An onboard request is about the project');
    change = findChange(input.change);
  } else if (NEEDS_CHANGE.includes(kind)) {
    throw new HttpError(400, `A ${kind} request needs a change`);
  }

  const options: NewRequest['options'] = {};
  if (input.section !== undefined && input.section !== null) {
    if (kind !== 'implement') throw new HttpError(400, 'Only implement requests take a section');
    const headings = change!.sections.map((section) => section.heading);
    if (typeof input.section !== 'string' || !headings.includes(input.section)) {
      throw new HttpError(
        400,
        `change "${change!.id}" has no task section "${String(input.section)}"`,
      );
    }
    options.section = input.section;
  }
  const delegate = parseDelegation(root, input, change);
  if (delegate) options.delegate = delegate;
  const model = delegate ? undefined : requestModel(root, kind, body);
  return { kind, change: change?.id ?? null, text, options, ...(model ? { model } : {}) };
}

/**
 * The `discusses` of a new request: the implement request it is a discussion about, which has
 * paused or is about to (add-design-handoff D3, D4). Undefined when the body has none.
 */
export function parseDiscusses(
  root: string,
  body: unknown,
  request: NewRequest,
): AgentRequest | undefined {
  const value = (body as Record<string, unknown>).discusses;
  if (value === undefined || value === null) return undefined;
  if (!Number.isInteger(value)) throw new HttpError(400, 'discusses must be a request id');
  if (request.kind !== 'explore') throw new HttpError(400, 'A discussion is an explore request');
  const about = existingRequest(root, String(value));
  if (!canPause(about)) {
    throw new HttpError(409, `Request #${about.id} is not an implement request of a lane`);
  }
  if (about.change !== request.change) {
    throw new HttpError(400, `Request #${about.id} is about change "${about.change}"`);
  }
  if (about.state !== 'paused' && about.state !== 'sent') {
    throw new HttpError(409, `Request #${about.id} is not paused`);
  }
  return about;
}

/**
 * The conversation a revise request with `decides` goes to: that of the discussion about the
 * paused request (add-design-handoff D5). Refused once it has ended, since no other agent knows
 * what was decided; the page then sends a revise request without `decides`.
 */
export function parseDecides(
  root: string,
  body: unknown,
  request: NewRequest,
  lanes: readonly LaneTarget[],
): Conversation | undefined {
  const value = (body as Record<string, unknown>).decides;
  if (value === undefined || value === null) return undefined;
  if (!Number.isInteger(value)) throw new HttpError(400, 'decides must be a request id');
  if (request.kind !== 'revise')
    throw new HttpError(400, 'A decision is written by a revise request');
  const about = existingRequest(root, String(value));
  if (about.state !== 'paused') throw new HttpError(409, `Request #${about.id} is not paused`);
  if (about.change !== request.change) {
    throw new HttpError(400, `Request #${about.id} is about change "${about.change}"`);
  }
  const { lane, session } = about.discussion ?? {};
  const alive = lanes.some(
    (target) =>
      target.id === lane && target.session.accepting && target.session.conversation === session,
  );
  if (!lane || !session || !alive) {
    throw new HttpError(409, 'The conversation of the discussion has ended');
  }
  return { lane, session };
}

/**
 * Continues a paused request. When its plan changed, `gate` runs first (add-design-handoff D7).
 * It goes behind the queued revise requests of its change, so it starts on the plan they write.
 */
export function continuePaused(
  root: string,
  id: number,
  gate: (request: AgentRequest) => void,
): AgentRequest {
  const request = existingRequest(root, String(id));
  if (request.state !== 'paused') throw new HttpError(409, `Request #${id} is not paused`);
  if (planChanged(root, request)) gate(request);
  const continued = continueRequest(root, id)!;
  if (continued.state !== 'queued') return continued;
  const queue = queuedRequests(root);
  const at = queue.findIndex((other) => other.id === id);
  let revise = -1;
  queue.forEach((other, index) => {
    if (other.kind === 'revise' && other.change === request.change) revise = index;
  });
  if (revise < at) return continued;
  // Between that revise and what follows it, and below the next id, as a moved request is.
  const after = queue[revise + 1]?.order ?? Math.max(...readRequests(root).map((r) => r.id)) + 1;
  return updateRequest(root, id, { order: (queue[revise]!.order + after) / 2 })!;
}

/** The body of `POST /api/requests/:id/move`. */
export function parseMove(body: unknown): Move {
  const to = (body as { to?: unknown } | null)?.to;
  if (!MOVES.includes(to as Move)) throw new HttpError(400, `to must be ${MOVES.join(', ')}`);
  return to as Move;
}

/** The `replace` of a new implement request: the queued request it takes the place of. */
export function parseReplace(body: unknown): number | undefined {
  const value = (body as Record<string, unknown>).replace;
  if (value === undefined || value === null) return undefined;
  if (!Number.isInteger(value)) throw new HttpError(400, 'replace must be a request id');
  return value as number;
}

/**
 * Creates an implement request unless its change already has one queued, paused, taken, or being
 * worked on in any lane (`running`). A request only marked sent does not count: Stargaze
 * never learns when a terminal session finishes it. `gate` runs after the check and before
 * anything is written, so a refused duplicate records no gate skip, and a request the gate
 * stops leaves the one it would replace in the queue.
 */
export function createImplement(
  root: string,
  request: NewRequest,
  running: readonly number[],
  replace: number | undefined,
  gate: () => void,
): AgentRequest {
  const idle = ['queued', 'paused'];
  const refuse = ({ id, state }: AgentRequest) => {
    const replaceable = idle.includes(state);
    return new HttpError(
      409,
      `Request #${id} to implement ${request.change} is already ` +
        `${replaceable ? state : 'with the agent'}.`,
      { existing: id, replaceable },
    );
  };
  const active = readRequests(root).filter(
    (other) =>
      other.kind === 'implement' &&
      other.change === request.change &&
      ([...idle, 'taken'].includes(other.state) || running.includes(other.id)),
  );
  const started = active.find((other) => !idle.includes(other.state));
  if (started) throw refuse(started);
  const kept = active.find((other) => other.id !== replace);
  if (kept) throw refuse(kept);
  gate();
  // A `wait` agent, another process, may have taken it since it was read.
  const now = active[0] && readRequest(root, active[0].id);
  if (now && !idle.includes(now.state)) throw refuse(now);
  if (active[0]) cancelRequest(root, active[0].id);
  return createRequest(root, request);
}

/** The request with this id, or 404; with `queued`, 409 unless it is still queued. */
export function existingRequest(root: string, id: string, queued = false): AgentRequest {
  const request = /^\d+$/.test(id) ? readRequest(root, Number(id)) : null;
  if (!request) throw new HttpError(404, `No request ${id}`);
  if (queued && request.state !== 'queued') {
    throw new HttpError(409, `Request ${id} is ${request.state}, not queued`);
  }
  return request;
}
