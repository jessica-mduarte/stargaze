import type { ChangeModel } from '../core/project.js';
import { isReachable, readConnection } from '../stargaze/connection.js';
import {
  REQUEST_KINDS,
  isAgentWaiting,
  readRequest,
  cancelRequest,
  createRequest,
  MOVES,
  readRequests,
  type AgentRequest,
  type Move,
  type NewRequest,
  type RequestKind,
} from '../stargaze/requests.js';
import { waitingReasons, type LaneTarget } from '../stargaze/dispatch.js';
import type { WaitingReason } from '../stargaze/schedule.js';
import { HttpError } from './router.js';

/*
 * The request endpoints' logic: validating what the page sends before the store writes it,
 * and the agent connection state. Delivery itself is `deliverQueued` (src/stargaze/dispatch.ts).
 */

const MAX_TEXT = 20_000;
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
}

export async function listRequests(
  root: string,
  change: string | null,
  lanes: readonly LaneTarget[],
  home?: string,
): Promise<{ requests: ListedRequest[] }> {
  const all = readRequests(root);
  const requests = change ? all.filter((request) => request.change === change) : all;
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

/** Validates a new request from the page; `findChange` throws 404 for an unknown change. */
export function parseNewRequest(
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
  return { kind, change: change?.id ?? null, text, options };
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
 * Creates an implement request unless its change already has one queued, taken, or being worked
 * on in any lane (`running`). A request only marked sent does not count: Stargaze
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
  const refuse = (id: number, replaceable: boolean) =>
    new HttpError(
      409,
      `Request #${id} to implement ${request.change} is ` +
        `${replaceable ? 'already queued' : 'already with the agent'}.`,
      { existing: id, replaceable },
    );
  const active = readRequests(root).filter(
    (other) =>
      other.kind === 'implement' &&
      other.change === request.change &&
      (other.state === 'queued' || other.state === 'taken' || running.includes(other.id)),
  );
  const started = active.find((other) => other.state !== 'queued');
  if (started) throw refuse(started.id, false);
  const kept = active.find((other) => other.id !== replace);
  if (kept) throw refuse(kept.id, true);
  gate();
  // A `wait` agent, another process, may have taken it since it was read.
  if (active[0] && readRequest(root, active[0].id)?.state !== 'queued')
    throw refuse(active[0].id, false);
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
