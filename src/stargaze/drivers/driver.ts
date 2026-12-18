import type { Entry, NewEntry, PromptAnswer, SessionState } from '../session.js';

/*
 * What a protocol driver needs from the session core, and what the core asks of a driver
 * (add-agent-choice, design D1). The core owns the process, the states, the transcript, the
 * queue and the timers; a driver turns its agent's lines into entries and the user's
 * messages and answers into its agent's lines.
 */

export type PromptEntry = Extract<Entry, { kind: 'prompt' }>;

/** An open prompt: its entry and whatever the driver needs to answer it. */
export interface OpenPrompt {
  entry: PromptEntry;
  data: unknown;
}

export interface SessionInfo {
  sessionId?: string | null;
  version?: string | null;
  permissionMode?: string | null;
  cost?: number | null;
}

export interface DriverIO {
  readonly root: string;
  /** The Stargaze version, for the client info some protocols send. */
  readonly clientVersion: string;
  readonly state: SessionState;
  /** True after the user stopped the current turn, until the turn ends. */
  readonly interrupted: boolean;
  add(entry: NewEntry): Entry;
  update(entry: Entry): void;
  /** Writes one line: the message as JSON. */
  write(message: unknown): void;
  /** The handshake is done: queued messages may go. */
  ready(): void;
  /** The agent refused the session: it ends with this message. */
  fail(message: string): void;
  info(info: SessionInfo): void;
  /** Opens a prompt for the user (the session waits for the answer). */
  prompt(entry: Omit<PromptEntry, 'kind' | 'seq' | 'at' | 'status'>, data: unknown): PromptEntry;
  /** The current turn ended; `error` when the agent reported one. */
  turnEnded(error?: string): void;
}

export interface AnswerResult {
  status: 'allowed' | 'denied' | 'answered';
  /** The broader choice accepted, in words. */
  applied?: string;
}

export interface AgentDriver {
  /** Arguments after the program. */
  readonly args: string[];
  /** Called once the process is spawned: send the handshake. */
  open(): void;
  /** One line of the agent's output. */
  line(text: string): void;
  /** Sends one user message, unchanged. */
  send(text: string): void;
  answer(prompt: OpenPrompt, answer: PromptAnswer): AnswerResult;
  /** Stops the current turn; `open` are the prompts the core is about to cancel. */
  interrupt(open: OpenPrompt[]): void;
  /** The process ended or is ending: clear timers. */
  close(): void;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Parses one line of JSON, or undefined when it is not a JSON object. */
export function parseLine(line: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(line);
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
