import type { PromptAnswer, SessionSnapshot } from '../stargaze/session.js';
import { HttpError } from './router.js';

/*
 * Request bodies of the dashboard session endpoints (design D6), checked before they reach
 * the session, and the answer for a project with no session yet.
 */

/** What `GET /api/session` returns before any session was started. */
export const NO_SESSION: SessionSnapshot = {
  state: 'none',
  sessionId: null,
  claudeVersion: null,
  permissionMode: null,
  startedAt: null,
  cost: null,
  reason: null,
  waiting: 0,
  entries: [],
};

export const CLAUDE_NOT_FOUND =
  'Claude Code was not found. Install it (see https://claude.com/claude-code), log in once ' +
  'with "claude", then start the session again.';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The text of `POST /api/session/message`. */
export function parseMessage(body: unknown): string {
  const text = isRecord(body) ? body.text : undefined;
  if (typeof text !== 'string') throw new HttpError(400, 'Expected { "text": string }');
  if (!text.trim()) throw new HttpError(400, 'Write a message first');
  return text;
}

/** The answer of `POST /api/session/prompts/:id`. */
export function parseAnswer(body: unknown): PromptAnswer {
  const answer = isRecord(body) ? body.answer : undefined;
  if (!isRecord(answer)) throw new HttpError(400, 'Expected { "answer": { "kind": ... } }');
  switch (answer.kind) {
    case 'allow':
      if (answer.suggestion === undefined) return { kind: 'allow' };
      if (!Number.isInteger(answer.suggestion) || (answer.suggestion as number) < 0) {
        throw new HttpError(400, '"suggestion" must be the index of a suggestion');
      }
      return { kind: 'allow', suggestion: answer.suggestion as number };
    case 'deny':
      return { kind: 'deny' };
    case 'answers': {
      const answers = answer.answers;
      if (!isRecord(answers) || Object.values(answers).some((value) => typeof value !== 'string')) {
        throw new HttpError(400, 'Expected "answers" to map each question to its answer');
      }
      return { kind: 'answers', answers: answers as Record<string, string> };
    }
    default:
      throw new HttpError(400, 'Unknown answer kind');
  }
}

/** The `after` query parameter: entries newer than this sequence number. */
export function parseAfter(value: string | null): number {
  if (value === null || value === '') return 0;
  const after = Number(value);
  if (!Number.isInteger(after) || after < 0) throw new HttpError(400, '"after" must be a number');
  return after;
}
