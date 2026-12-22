import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { changeGates, type GateId, type GateResult } from '../core/gates.js';
import { derivePhase, type Phase } from '../core/phase.js';
import type { ChangeModel } from '../core/project.js';
import { hasSkips } from '../stargaze/gates.js';
import {
  addComment,
  artifactFiles,
  coveredFiles,
  decide,
  pendingRound,
  readRounds,
  reviewOverview,
  scopeState,
  type ReviewComment,
  type ReviewOverview,
  type ReviewScope,
  type ReviewState,
} from '../stargaze/reviews.js';
import { HttpError } from './router.js';

/*
 * The review endpoints' logic: reading a change's reviews and validating what the
 * page sends before the store writes it. These are the dashboard's only writes.
 */

/** Largest request body the review endpoints accept. */
const MAX_BODY_BYTES = 256 * 1024;
const MAX_TEXT = 10_000;
const MAX_QUOTE = 500;

export function changeDir(root: string, change: ChangeModel): string {
  return join(root, ...change.path.split('/'));
}

export function readReviews(root: string, change: ChangeModel): ReviewOverview {
  return reviewOverview(changeDir(root, change), change.path, change.artifacts);
}

export interface ChangeReview {
  /** The review state of the whole change. */
  review: ReviewState;
  /** Id of the newest open review request an agent made (any scope), for notifications. */
  reviewRequest: string | null;
}

/**
 * Review facts of a change for the change list. A change that was never reviewed costs
 * one directory read; covered files are only hashed for an approval.
 */
export function changeReview(root: string, change: ChangeModel): ChangeReview {
  const dir = changeDir(root, change);
  const { rounds } = readRounds(dir);
  if (rounds.length === 0) return { review: 'none', reviewRequest: null };
  const read = (path: string) => {
    try {
      return readFileSync(join(dir, path), 'utf8');
    } catch {
      return null;
    }
  };
  const { state } = scopeState(
    rounds,
    { type: 'change' },
    artifactFiles(dir, change.artifacts),
    read,
  );
  const requests = rounds.filter(
    (round) => round.status === 'pending' && round.requestedBy === 'agent',
  );
  return { review: state, reviewRequest: requests.at(-1)?.id ?? null };
}

/** Review facts of an active change plus its phase, gates and whether a gate was skipped. */
export interface ChangeStatus extends ChangeReview {
  phase: Phase;
  gates: Record<GateId, GateResult>;
  /** True when the change has at least one recorded gate skip. */
  gateSkipped: boolean;
}

/** The phase and gates of an active change, from its files, review state and skip records. */
export function changeStatus(root: string, change: ChangeModel): ChangeStatus {
  const facts = changeReview(root, change);
  return {
    ...facts,
    phase: derivePhase(change.state, change.progress, facts.review),
    gates: changeGates({ review: facts.review, progress: change.progress }),
    gateSkipped: hasSkips(changeDir(root, change)),
  };
}

/** Reads a JSON request body, refusing bodies that are too large or not JSON. */
export async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const body = await readOptionalJsonBody(req);
  if (body === undefined) throw new HttpError(400, 'Request body must be JSON');
  return body;
}

/** Like readJsonBody, but an empty body is undefined. */
export async function readOptionalJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body too large');
    chunks.push(chunk);
  }
  if (size === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new HttpError(400, 'Request body must be JSON');
  }
}

/** Records a decision from the page; answers with the change's reviews afterwards. */
export function decideFromPage(root: string, change: ChangeModel, body: unknown): ReviewOverview {
  const input = object(body, 'Request body');
  const scope = parseScope(input.scope, change);
  const status = input.status;
  if (status !== 'approved' && status !== 'changes-requested') {
    throw new HttpError(400, 'status must be "approved" or "changes-requested"');
  }
  const message = optionalText(input.message, 'message', MAX_TEXT)?.trim() || undefined;
  const comments =
    input.comments === undefined
      ? []
      : array(input.comments, 'comments').map((item) => parseComment(item, change));
  const dir = changeDir(root, change);
  if (status === 'changes-requested' && !message && comments.length === 0) {
    const pendingComments = pendingRound(readRounds(dir).rounds, scope)?.comments.length ?? 0;
    if (pendingComments === 0) {
      throw new HttpError(400, 'Requesting changes needs a message or at least one comment');
    }
  }
  const files = coveredFiles(scope, artifactFiles(dir, change.artifacts));
  decide(dir, { scope, status, message, comments }, files, (path) => {
    try {
      return readFileSync(join(dir, path), 'utf8');
    } catch {
      return null;
    }
  });
  return readReviews(root, change);
}

/** Adds a comment from the page to the scope's pending round. */
export function commentFromPage(root: string, change: ChangeModel, body: unknown): ReviewOverview {
  const input = object(body, 'Request body');
  const scope = parseScope(input.scope, change);
  addComment(changeDir(root, change), scope, parseComment(input.comment, change));
  return readReviews(root, change);
}

function parseScope(value: unknown, change: ChangeModel): ReviewScope {
  const scope = object(value, 'scope');
  if (scope.type === 'change') return { type: 'change' };
  if (scope.type === 'artifact') {
    const id = scope.artifact;
    if (typeof id !== 'string' || !change.artifacts.some((artifact) => artifact.id === id)) {
      throw new HttpError(400, `Change "${change.id}" has no artifact "${String(id)}"`);
    }
    return { type: 'artifact', artifact: id };
  }
  throw new HttpError(400, 'scope.type must be "change" or "artifact"');
}

function parseComment(value: unknown, change: ChangeModel): ReviewComment {
  const comment = object(value, 'comment');
  const file = comment.file;
  if (typeof file !== 'string' || !change.files.includes(file)) {
    throw new HttpError(400, `Change "${change.id}" has no document "${String(file)}"`);
  }
  const { startLine, endLine } = comment;
  if (!isLine(startLine) || !isLine(endLine) || endLine < startLine) {
    throw new HttpError(400, 'startLine and endLine must be line numbers, start first');
  }
  const text = optionalText(comment.text, 'comment text', MAX_TEXT)?.trim();
  if (!text) throw new HttpError(400, 'A comment needs text');
  const quote = optionalText(comment.quote, 'quote', MAX_QUOTE) ?? '';
  return { file, startLine, endLine, quote, text };
}

function isLine(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1;
}

function object(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, `${name} must be an object`);
  }
  return value as Record<string, unknown>;
}

function array(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) throw new HttpError(400, `${name} must be a list`);
  return value;
}

function optionalText(value: unknown, name: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new HttpError(400, `${name} must be text`);
  if (value.length > max) throw new HttpError(400, `${name} is longer than ${max} characters`);
  return value;
}
