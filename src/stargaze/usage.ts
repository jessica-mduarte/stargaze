import { join } from 'node:path';
import { changeFolder } from '../core/changes.js';
import { OPENSPEC_DIR } from '../core/root.js';
import type { ReaderWarning } from '../core/warnings.js';
import { type AgentId, isAgentId } from './agents.js';
import type { TurnUsage } from './drivers/driver.js';
import { appendJsonLines, readJsonLines } from './jsonl.js';
import { readRequest } from './requests.js';
import type { AgentSession } from './session.js';

/*
 * The usage store (add-token-usage): one line per finished turn of a dashboard session, with
 * the tokens the agent reported. A turn about a change goes to that change's
 * `.stargaze/usage.jsonl`, so it moves with the change on archive; any other turn goes to
 * `openspec/.stargaze/usage.jsonl`. Tokens only, never money, and never an estimate: a turn
 * without a report is recorded with null counts.
 */

export interface UsageRecord extends TurnUsage {
  /** ISO time the turn ended. */
  at: string;
  agent: AgentId;
  sessionId: string | null;
  requestId?: number;
  change?: string;
}

/** `dir` is a change folder, or `openspec/` for turns without a change. */
export const usagePath = (dir: string): string => join(dir, '.stargaze', 'usage.jsonl');

export function readUsage(
  dir: string,
  shownAs: string,
): { entries: UsageRecord[]; warnings: ReaderWarning[] } {
  return readJsonLines(usagePath(dir), `${shownAs}/.stargaze/usage.jsonl`, isRecordLine);
}

/** Appends one turn to the file it belongs to. */
export function recordUsage(root: string, record: UsageRecord): void {
  const dir = record.change === undefined ? null : changeFolder(root, record.change);
  appendJsonLines(usagePath(dir ?? join(root, OPENSPEC_DIR)), [record]);
}

const NOT_REPORTED: TurnUsage = { input: null, output: null, cacheRead: null, cacheWrite: null };

/**
 * Records every turn the session ends. A file that cannot be written must not stop the
 * session, so the failure goes to `onError`.
 */
export function recordSessionUsage(
  root: string,
  session: Pick<AgentSession, 'subscribe' | 'snapshot'>,
  onError: (error: unknown) => void,
): () => void {
  return session.subscribe((event) => {
    if (event.type !== 'entry' || event.entry.kind !== 'turn') return;
    const { at, requestId, usage } = event.entry;
    const { agent, sessionId } = session.snapshot(Infinity);
    if (!agent) return;
    try {
      const change = requestId === undefined ? null : readRequest(root, requestId)?.change;
      recordUsage(root, {
        at,
        agent,
        sessionId,
        ...(requestId !== undefined ? { requestId } : {}),
        ...(change ? { change } : {}),
        ...(usage ?? NOT_REPORTED),
      });
    } catch (error) {
      onError(error);
    }
  });
}

function isRecordLine(value: unknown): value is UsageRecord {
  const line = value as Partial<UsageRecord> | null;
  const count = (n: unknown) => n === null || (typeof n === 'number' && n >= 0);
  return (
    typeof line === 'object' &&
    line !== null &&
    typeof line.at === 'string' &&
    !Number.isNaN(Date.parse(line.at)) &&
    isAgentId(line.agent) &&
    (line.sessionId === null || typeof line.sessionId === 'string') &&
    count(line.input) &&
    count(line.output) &&
    count(line.cacheRead) &&
    count(line.cacheWrite)
  );
}
