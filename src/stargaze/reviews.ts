import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findMatchingFiles } from '../core/glob.js';
import type { ReaderWarning } from '../core/warnings.js';

/*
 * The reviews store: one JSON file per review round in `<change>/.stargaze/reviews/`.
 * A round starts as a pending request (from an agent) or directly as a decision (from
 * the dashboard). Deciding a pending round rewrites that same file, so history is one
 * file per round and reads well in git. These are the only files Stargaze writes in a
 * project, and only when a review is requested or decided.
 */

export type ReviewStatus = 'pending' | 'approved' | 'changes-requested';

export interface ReviewScope {
  type: 'change' | 'artifact';
  /** The artifact id, for an artifact scope. */
  artifact?: string;
}

export interface ReviewComment {
  /** File relative to the change folder, with `/` separators. */
  file: string;
  startLine: number;
  endLine: number;
  /** A short quote of the commented text. */
  quote: string;
  text: string;
}

export interface FileSnapshot {
  /** Relative to the change folder, with `/` separators. */
  path: string;
  /** sha256 of the content with line endings normalized to LF. */
  sha256: string;
  content: string;
}

export interface ReviewRound {
  id: string;
  scope: ReviewScope;
  status: ReviewStatus;
  requestedBy: 'agent' | 'user';
  requestedAt: string;
  decidedAt?: string;
  message?: string;
  comments: ReviewComment[];
  /** What the round covered, as it was when the decision was made (empty while pending). */
  files: FileSnapshot[];
}

/** `none`: no round covers the scope. `stale`: approved, but a covered file changed since. */
export type ReviewState = 'none' | 'pending' | 'approved' | 'stale' | 'changes-requested';

export interface ScopeState {
  state: ReviewState;
  /** The round the state comes from. */
  round: ReviewRound | null;
  /** For `stale`: the covered files that changed, appeared or disappeared since approval. */
  changedFiles: string[];
}

/** The files each artifact of a change consists of, relative to the change folder. */
export type ArtifactFiles = ReadonlyMap<string, readonly string[]>;

/** Reads a file of the change as it is now, or null when it does not exist. */
export type ReadCurrent = (path: string) => string | null;

export function reviewsDir(changeDir: string): string {
  return join(changeDir, '.stargaze', 'reviews');
}

/** sha256 of a text with CRLF and CR line endings treated as LF. */
export function contentHash(content: string): string {
  return createHash('sha256').update(content.replace(/\r\n?/g, '\n')).digest('hex');
}

/** Every review round of a change, oldest first. Unreadable files become warnings. */
export function readRounds(
  changeDir: string,
  changePath = '',
): { rounds: ReviewRound[]; warnings: ReaderWarning[] } {
  const dir = reviewsDir(changeDir);
  let names: string[];
  try {
    names = readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .sort();
  } catch {
    return { rounds: [], warnings: [] };
  }
  const rounds: ReviewRound[] = [];
  const warnings: ReaderWarning[] = [];
  for (const name of names) {
    const path = `${changePath}${changePath ? '/' : ''}.stargaze/reviews/${name}`;
    try {
      const round = JSON.parse(readFileSync(join(dir, name), 'utf8')) as ReviewRound;
      if (!isRound(round)) throw new Error('not a review round');
      rounds.push(round);
    } catch (error) {
      warnings.push({ path, message: `Could not read review: ${(error as Error).message}` });
    }
  }
  return { rounds, warnings };
}

function isRound(value: unknown): value is ReviewRound {
  const round = value as Partial<ReviewRound> | null;
  return (
    typeof round === 'object' &&
    round !== null &&
    typeof round.id === 'string' &&
    (round.scope?.type === 'change' || round.scope?.type === 'artifact') &&
    (round.status === 'pending' ||
      round.status === 'approved' ||
      round.status === 'changes-requested') &&
    typeof round.requestedAt === 'string' &&
    Array.isArray(round.comments) &&
    Array.isArray(round.files)
  );
}

/** The last item that matches, or null. (`Array.prototype.findLast` is not in the web app's ES2022 lib, which also compiles this file through the server tests.) */
function findLast<T>(items: readonly T[], matches: (item: T) => boolean): T | null {
  for (let index = items.length - 1; index >= 0; index--)
    if (matches(items[index]!)) return items[index]!;
  return null;
}

function sameScope(a: ReviewScope, b: ReviewScope): boolean {
  return a.type === b.type && (a.type === 'change' || a.artifact === b.artifact);
}

/** File name of a round: its id, which starts with a sortable time (no `:`, for Windows). */
function newId(now: Date): string {
  return `${now.toISOString().replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}`;
}

/** The time an id starts with, or NaN for a name that is not a round id. */
function idTime(id: string): number {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z/.exec(id);
  return match ? Date.parse(`${match[1]}:${match[2]}:${match[3]}.${match[4]}Z`) : Number.NaN;
}

/**
 * A new round id that sorts after every round already in the folder. Rounds are read in id
 * order, so two rounds written in the same millisecond must not be ordered by the random
 * suffix: the later one moves one millisecond past the newest existing id.
 */
function nextId(changeDir: string, now: Date): string {
  let time = now.getTime();
  let names: string[] = [];
  try {
    names = readdirSync(reviewsDir(changeDir)).filter((name) => name.endsWith('.json'));
  } catch {
    // No reviews yet.
  }
  for (const name of names) {
    const existing = idTime(name);
    if (existing >= time) time = existing + 1;
  }
  return newId(new Date(time));
}

/** Writes a round atomically: a temporary file renamed over the target. */
export function writeRound(changeDir: string, round: ReviewRound): void {
  const dir = reviewsDir(changeDir);
  mkdirSync(dir, { recursive: true });
  const target = join(dir, `${round.id}.json`);
  const temporary = `${target}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(round, null, 2)}\n`);
  try {
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/** The newest pending round with this scope, if any. */
export function pendingRound(rounds: ReviewRound[], scope: ReviewScope): ReviewRound | null {
  return findLast(rounds, (round) => round.status === 'pending' && sameScope(round.scope, scope));
}

/**
 * Records that a review is wanted: reuses the newest pending round with the same scope,
 * or writes a new one. Returns the pending round and whether it was created.
 */
export function requestReview(
  changeDir: string,
  scope: ReviewScope,
  requestedBy: ReviewRound['requestedBy'] = 'agent',
  now = new Date(),
): { round: ReviewRound; created: boolean } {
  const existing = pendingRound(readRounds(changeDir).rounds, scope);
  if (existing) return { round: existing, created: false };
  return { round: openRequest(changeDir, scope, requestedBy, now), created: true };
}

/** Writes a new pending round, even when an older one with the same scope is open. */
export function openRequest(
  changeDir: string,
  scope: ReviewScope,
  requestedBy: ReviewRound['requestedBy'] = 'agent',
  now = new Date(),
): ReviewRound {
  const round: ReviewRound = {
    id: nextId(changeDir, now),
    scope: normalizeScope(scope),
    status: 'pending',
    requestedBy,
    requestedAt: now.toISOString(),
    comments: [],
    files: [],
  };
  writeRound(changeDir, round);
  return round;
}

export interface Decision {
  scope: ReviewScope;
  status: Exclude<ReviewStatus, 'pending'>;
  message?: string;
  comments?: ReviewComment[];
}

/**
 * Records a decision, with a snapshot of the files the scope covers now. A pending round
 * with the same scope is decided in place; otherwise a new round is written.
 */
export function decide(
  changeDir: string,
  decision: Decision,
  covered: readonly string[],
  readCurrent: ReadCurrent,
  now = new Date(),
): ReviewRound {
  const pending = pendingRound(readRounds(changeDir).rounds, decision.scope);
  const files: FileSnapshot[] = [];
  for (const path of [...new Set(covered)].sort()) {
    const content = readCurrent(path);
    if (content !== null) files.push({ path, sha256: contentHash(content), content });
  }
  const message = decision.message?.trim();
  const round: ReviewRound = {
    id: pending?.id ?? nextId(changeDir, now),
    scope: normalizeScope(decision.scope),
    status: decision.status,
    requestedBy: pending?.requestedBy ?? 'user',
    requestedAt: pending?.requestedAt ?? now.toISOString(),
    decidedAt: now.toISOString(),
    ...(message ? { message } : {}),
    comments: [...(pending?.comments ?? []), ...(decision.comments ?? [])],
    files,
  };
  writeRound(changeDir, round);
  return round;
}

function normalizeScope(scope: ReviewScope): ReviewScope {
  return scope.type === 'change'
    ? { type: 'change' }
    : { type: 'artifact', artifact: scope.artifact! };
}

/** The files a scope covers now: every artifact's files, or one artifact's. */
export function coveredFiles(scope: ReviewScope, artifactFiles: ArtifactFiles): string[] {
  const lists =
    scope.type === 'change'
      ? [...artifactFiles.values()]
      : [artifactFiles.get(scope.artifact!) ?? []];
  return [...new Set(lists.flat())].sort();
}

/**
 * The review state of a scope. A change scope looks at change rounds. An artifact scope
 * looks at rounds for that artifact and at change rounds, which count for every artifact
 * they covered; their staleness is judged on that artifact's files only.
 */
export function scopeState(
  rounds: ReviewRound[],
  scope: ReviewScope,
  artifactFiles: ArtifactFiles,
  readCurrent: ReadCurrent,
): ScopeState {
  const files = coveredFiles(scope, artifactFiles);
  const round =
    findLast(rounds, (candidate) => {
      if (sameScope(candidate.scope, scope)) return true;
      if (scope.type !== 'artifact' || candidate.scope.type !== 'change') return false;
      // A pending change request covers everything; a decided one, what it snapshotted.
      return (
        candidate.status === 'pending' || candidate.files.some((file) => files.includes(file.path))
      );
    }) ?? null;
  if (!round) return { state: 'none', round: null, changedFiles: [] };
  if (round.status !== 'approved') return { state: round.status, round, changedFiles: [] };

  const snapshot = new Map(
    round.files
      .filter((file) => scope.type === 'change' || files.includes(file.path))
      .map((file) => [file.path, file.sha256]),
  );
  const changed = new Set<string>();
  for (const [path, sha256] of snapshot) {
    const content = readCurrent(path);
    if (content === null || contentHash(content) !== sha256) changed.add(path);
  }
  for (const path of files) if (!snapshot.has(path)) changed.add(path);
  const changedFiles = [...changed].sort();
  return { state: changedFiles.length > 0 ? 'stale' : 'approved', round, changedFiles };
}

/**
 * Adds a comment to the pending round of a scope, so the next decision includes it.
 * With no pending round, one is opened on the user's behalf.
 */
export function addComment(
  changeDir: string,
  scope: ReviewScope,
  comment: ReviewComment,
  now = new Date(),
): ReviewRound {
  const { round } = requestReview(changeDir, scope, 'user', now);
  const updated = { ...round, comments: [...round.comments, comment] };
  writeRound(changeDir, updated);
  return updated;
}

/** The files each artifact of a change consists of now (its output path or glob matches). */
export function artifactFiles(
  changeDir: string,
  artifacts: readonly { id: string; generates: string }[],
): Map<string, string[]> {
  return new Map(
    artifacts.map((artifact) => [artifact.id, findMatchingFiles(changeDir, artifact.generates)]),
  );
}

const TICKED = /^(\s*(?:[-*+]|\d{1,9}[.)])\s*\[)\s*[^\]\s]\s*\](?![([])/gm;

/**
 * The hash of each plan file of a change, taken with every task box emptied, so that ticking a
 * task is no change of the plan (add-design-handoff D7).
 */
export function planHashes(
  changeDir: string,
  artifacts: readonly { id: string; generates: string }[],
): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const path of coveredFiles({ type: 'change' }, artifactFiles(changeDir, artifacts))) {
    try {
      const content = readFileSync(join(changeDir, path), 'utf8');
      hashes[path] = contentHash(content.replace(TICKED, '$1 ]'));
    } catch {
      // Removed just now: it counts as gone.
    }
  }
  return hashes;
}

/** Whether a plan file was edited, added or removed between the two. */
export function samePlan(a: Record<string, string>, b: Record<string, string>): boolean {
  const paths = Object.keys(a);
  return paths.length === Object.keys(b).length && paths.every((path) => a[path] === b[path]);
}

export interface ReviewOverview {
  /** Every round, oldest first. */
  rounds: ReviewRound[];
  /** The state of the whole change. */
  change: ScopeSummary;
  /** The state of each artifact, by id. */
  artifacts: Record<string, ScopeSummary>;
  warnings: ReaderWarning[];
}

export interface ScopeSummary {
  state: ReviewState;
  /** Id of the round the state comes from. */
  roundId: string | null;
  changedFiles: string[];
  /** The files the scope covers now, relative to the change folder. */
  files: string[];
}

/** Reads a change's reviews and works out the state of the change and of each artifact. */
export function reviewOverview(
  changeDir: string,
  changePath: string,
  artifacts: readonly { id: string; generates: string }[],
): ReviewOverview {
  const { rounds, warnings } = readRounds(changeDir, changePath);
  const files = artifactFiles(changeDir, artifacts);
  const readCurrent: ReadCurrent = (path) => {
    try {
      return readFileSync(join(changeDir, path), 'utf8');
    } catch {
      return null;
    }
  };
  const summary = (scope: ReviewScope): ScopeSummary => {
    const { state, round, changedFiles } = scopeState(rounds, scope, files, readCurrent);
    return {
      state,
      roundId: round?.id ?? null,
      changedFiles,
      files: coveredFiles(scope, files),
    };
  };
  return {
    rounds,
    change: summary({ type: 'change' }),
    artifacts: Object.fromEntries(
      artifacts.map((artifact) => [
        artifact.id,
        summary({ type: 'artifact', artifact: artifact.id }),
      ]),
    ),
    warnings,
  };
}
