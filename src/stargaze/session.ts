import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { AGENTS, type AgentId } from './agents.js';
import { type Command, spawnArgs } from './command.js';
import { AcpDriver } from './drivers/acp.js';
import { ClaudeDriver } from './drivers/claude.js';
import { CodexDriver } from './drivers/codex.js';
import {
  addUsage,
  type AgentDriver,
  type DriverIO,
  hasUsage,
  type OpenPrompt,
  type PromptEntry,
  type SessionInfo,
  type TurnUsage,
} from './drivers/driver.js';
import type { AgentModel } from './models.js';

/*
 * The dashboard's agent session (add-dashboard-session D1–D3, D6; add-agent-choice D1): one
 * long-lived agent process, started only when the user asks. Messages go in as the user's
 * own prompts; the agent's output comes back as a capped transcript of short entries;
 * permission and question prompts wait for the user's answer. This core owns the process,
 * the states, the queue and the timers; a driver per protocol speaks to the agent.
 */

export { DENY_MESSAGE, MCP_POLL_MS, MCP_WAIT_MS, SESSION_ARGS } from './drivers/claude.js';

export const IDLE_STOP_MS = 60 * 60 * 1000;
export const STOP_GRACE_MS = 5000;
export const MAX_ENTRIES = 2000;
export const STDERR_LINES = 20;

export type SessionState = 'none' | 'starting' | 'ready' | 'busy' | 'waiting' | 'stopped' | 'ended';
export type StopReason = 'user' | 'idle' | 'shutdown';

export interface Question {
  question: string;
  header?: string;
  multiSelect?: boolean;
  options: { label: string; description?: string }[];
}

export type PromptAnswer =
  | { kind: 'allow'; suggestion?: number }
  | { kind: 'deny' }
  | { kind: 'answers'; answers: Record<string, string> };

interface EntryBase {
  seq: number;
  at: string;
}

export type Entry = EntryBase &
  (
    | { kind: 'user'; text: string; requestId?: number }
    | { kind: 'assistant'; text: string }
    | {
        kind: 'tool';
        text: string;
        error?: boolean;
        /** True once a permission prompt for this same tool call replaced the line. */
        replaced?: boolean;
      }
    | {
        kind: 'prompt';
        id: string;
        tool: string;
        summary: string;
        input: Record<string, unknown>;
        /** What each of the agent's broader choices would do, in words. */
        suggestions: string[];
        questions?: Question[];
        status: 'open' | 'allowed' | 'denied' | 'answered' | 'cancelled';
        /** The broader choice the user accepted, in words. */
        applied?: string;
      }
    | {
        kind: 'turn';
        outcome: 'done' | 'stopped' | 'error';
        error?: string;
        cost?: number;
        /** The tokens the agent reported for this turn; absent when it reported none. */
        usage?: TurnUsage;
        requestId?: number;
      }
    | { kind: 'notice'; text: string }
  );

/** An entry before the session gives it a number and a time. */
export type NewEntry = Entry extends infer E
  ? E extends Entry
    ? Omit<E, 'seq' | 'at'>
    : never
  : never;

export interface SessionSnapshot {
  state: SessionState;
  /** The agent of the current or last session. */
  agent: AgentId | null;
  /** The model the user chose for it; null for the agent's default. */
  model: string | null;
  sessionId: string | null;
  /** The agent's version, when its protocol reports it. */
  agentVersion: string | null;
  permissionMode: string | null;
  startedAt: string | null;
  cost: number | null;
  /** The tokens of every finished turn added up; null while no turn reported any. */
  usage: TurnUsage | null;
  /** Why the session stopped or ended. */
  reason: string | null;
  /** Messages typed during a turn, waiting for it to end. */
  waiting: number;
  entries: Entry[];
}

export type SessionEvent =
  | { type: 'entry'; entry: Entry }
  | { type: 'update'; entry: Entry }
  | { type: 'state'; snapshot: Omit<SessionSnapshot, 'entries'> };

export interface SessionOptions {
  root: string;
  /** The agent's program; `start` may give another agent and program. */
  command: Command;
  /** The agent (default Claude Code). */
  agent?: AgentId;
  /** The Stargaze version, sent as client info where a protocol asks for it. */
  clientVersion?: string;
  idleMs?: number;
  mcpWaitMs?: number;
  mcpPollMs?: number;
  stopGraceMs?: number;
  maxEntries?: number;
  /** Told the models the agent offers, when it says so as it starts. */
  onModels?: (agent: AgentId, models: AgentModel[]) => void;
  now?: () => Date;
  spawnProcess?: typeof spawn;
}

interface Outgoing {
  text: string;
  requestId?: number;
}

export interface StartOptions {
  agent: AgentId;
  /** The model to run; the agent's default without it. */
  model?: string;
  command: Command;
}

/** One dashboard session. A stopped or ended session keeps its transcript; start() resets it. */
export class AgentSession {
  private child: ChildProcessWithoutNullStreams | null = null;
  private driver: AgentDriver | null = null;
  private agent: AgentId | null = null;
  private model: string | null = null;
  private state: SessionState = 'none';
  private entries: Entry[] = [];
  private seq = 0;
  private sessionId: string | null = null;
  private agentVersion: string | null = null;
  private permissionMode: string | null = null;
  private startedAt: string | null = null;
  private cost: number | null = null;
  private usage: TurnUsage | null = null;
  private turnUsage: TurnUsage | null = null;
  private reason: string | null = null;
  private outbox: Outgoing[] = [];
  private currentRequest: number | undefined;
  private interrupted = false;
  private prompts = new Map<string, OpenPrompt>();
  private stderr: string[] = [];
  private lastError: string | null = null;
  /** Why the agent refused the session, when it did. */
  private failure: string | null = null;
  private stopping: StopReason | null = null;
  private idleTimer: NodeJS.Timeout | undefined;
  private killTimer: NodeJS.Timeout | undefined;
  private listeners = new Set<(event: SessionEvent) => void>();
  private exited: Promise<void> = Promise.resolve();

  constructor(private readonly options: SessionOptions) {}

  private get now(): Date {
    return this.options.now?.() ?? new Date();
  }

  subscribe(listener: (event: SessionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: SessionEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  get running(): boolean {
    return this.child !== null && !['stopped', 'ended', 'none'].includes(this.state);
  }

  /** Whether a typed message can be handed to the session now or after the current turn. */
  get accepting(): boolean {
    return ['starting', 'ready', 'busy', 'waiting'].includes(this.state);
  }

  /** Tells this run of the agent from earlier and later ones; undefined before the first. */
  get conversation(): string | undefined {
    return this.startedAt ?? undefined;
  }

  /** Whether the session can start on a request right now: ready, no message waiting, not stopping. */
  get free(): boolean {
    return this.state === 'ready' && this.outbox.length === 0 && this.stopping === null;
  }

  /** The request the agent is working on; undefined between turns and for a typed message. */
  get requestId(): number | undefined {
    return this.state === 'busy' || this.state === 'waiting' ? this.currentRequest : undefined;
  }

  snapshot(after = 0): SessionSnapshot {
    return { ...this.status(), entries: this.entries.filter((entry) => entry.seq > after) };
  }

  private status(): Omit<SessionSnapshot, 'entries'> {
    return {
      state: this.state,
      agent: this.agent,
      model: this.model,
      sessionId: this.sessionId,
      agentVersion: this.agentVersion,
      permissionMode: this.permissionMode,
      startedAt: this.startedAt,
      cost: this.cost,
      usage: this.usage,
      reason: this.reason,
      waiting: this.outbox.length,
    };
  }

  private setState(state: SessionState): void {
    this.state = state;
    this.emit({ type: 'state', snapshot: this.status() });
  }

  private add(entry: NewEntry): Entry {
    const full = { ...entry, seq: ++this.seq, at: this.now.toISOString() } as Entry;
    this.entries.push(full);
    const max = this.options.maxEntries ?? MAX_ENTRIES;
    if (this.entries.length > max) this.entries.splice(0, this.entries.length - max);
    this.emit({ type: 'entry', entry: full });
    return full;
  }

  private update(entry: Entry): void {
    this.emit({ type: 'update', entry });
  }

  /** What the driver may do to the session. */
  private io(): DriverIO {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const session = this;
    return {
      root: this.options.root,
      clientVersion: this.options.clientVersion ?? '0.0.0',
      model: this.model ?? undefined,
      get state() {
        return session.state;
      },
      get interrupted() {
        return session.interrupted;
      },
      add: (entry) => this.add(entry),
      update: (entry) => this.update(entry),
      write: (message) => this.write(message),
      ready: () => this.becomeReady(),
      fail: (message) => this.fail(message),
      info: (info) => this.setInfo(info),
      prompt: (entry, data) => this.openPrompt(entry, data),
      turnEnded: (error) => this.turnEnded(error),
    };
  }

  private createDriver(agent: AgentId): AgentDriver {
    const spec = AGENTS[agent];
    const io = this.io();
    switch (spec.protocol) {
      case 'claude':
        return new ClaudeDriver(io, this.options);
      case 'acp':
        return new AcpDriver(io, spec.args);
      case 'codex':
        return new CodexDriver(io, spec.args);
    }
  }

  /** Starts the agent (Claude Code unless another is given). Throws when one is running. */
  start(with_?: StartOptions): void {
    if (this.running) throw new Error('A session is already running.');
    this.reset();
    const agent = with_?.agent ?? this.options.agent ?? 'claude';
    const command = with_?.command ?? this.options.command;
    this.model = with_?.model ?? null;
    const driver = this.createDriver(agent);
    const spawnProcess = this.options.spawnProcess ?? spawn;
    const run = spawnArgs(command, driver.args);
    const child = spawnProcess(run.file, run.args, {
      cwd: this.options.root,
      shell: false,
      windowsHide: true,
      windowsVerbatimArguments: run.windowsVerbatimArguments,
      stdio: ['pipe', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams;
    this.child = child;
    this.driver = driver;
    this.agent = agent;
    this.startedAt = this.now.toISOString();
    this.setState('starting');
    this.add({ kind: 'notice', text: 'Session started.' });

    let resolveExit: () => void = () => {};
    this.exited = new Promise((resolve) => (resolveExit = resolve));
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      let index: number;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line && this.child === child) driver.line(line);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      this.stderr.push(...chunk.split(/\r?\n/).filter(Boolean));
      if (this.stderr.length > STDERR_LINES)
        this.stderr.splice(0, this.stderr.length - STDERR_LINES);
    });
    child.stdin.on('error', () => {}); // The process may exit before a write lands.
    const exit = (code: number | null) => {
      if (this.child !== child) return;
      this.onExit(code);
      resolveExit();
    };
    child.on('error', (error) => {
      this.lastError = error.message;
      // A program that could not be started never emits 'close'.
      if (child.pid === undefined) exit(null);
    });
    child.on('close', exit);

    driver.open();
  }

  private reset(): void {
    this.entries = [];
    this.agent = null;
    this.model = null;
    this.sessionId = null;
    this.agentVersion = null;
    this.permissionMode = null;
    this.cost = null;
    this.usage = null;
    this.turnUsage = null;
    this.reason = null;
    this.outbox = [];
    this.currentRequest = undefined;
    this.interrupted = false;
    this.prompts.clear();
    this.stderr = [];
    this.lastError = null;
    this.failure = null;
    this.stopping = null;
  }

  private setInfo(info: SessionInfo): void {
    if (info.sessionId !== undefined) this.sessionId = info.sessionId;
    if (info.version !== undefined) this.agentVersion = info.version;
    if (info.models && this.agent) this.options.onModels?.(this.agent, info.models);
    if (info.cost !== undefined) this.cost = info.cost;
    if (info.usage !== undefined) this.turnUsage = hasUsage(info.usage) ? info.usage : null;
    if (info.permissionMode !== undefined && info.permissionMode !== this.permissionMode) {
      this.permissionMode = info.permissionMode;
      this.emit({ type: 'state', snapshot: this.status() });
    }
  }

  private becomeReady(): void {
    if (this.state !== 'starting') return;
    this.setState('ready');
    this.flush();
  }

  /** The agent refused the session: end it with the agent's message. */
  private fail(message: string): void {
    if (!this.child || this.failure) return;
    this.failure = message;
    this.child.kill();
  }

  /** Sends a message, or queues it until the session is ready or the turn ends. */
  send(text: string, requestId?: number): void {
    if (!this.accepting) throw new Error('No session is running.');
    if (!text.trim()) return;
    this.outbox.push({ text, ...(requestId !== undefined ? { requestId } : {}) });
    this.emit({ type: 'state', snapshot: this.status() });
    this.flush();
  }

  private flush(): void {
    if (this.state !== 'ready') return;
    const next = this.outbox.shift();
    if (!next) return this.armIdle();
    clearTimeout(this.idleTimer);
    this.currentRequest = next.requestId;
    this.interrupted = false;
    this.add({
      kind: 'user',
      text: next.text,
      ...(next.requestId !== undefined ? { requestId: next.requestId } : {}),
    });
    this.driver?.send(next.text);
    this.setState('busy');
  }

  private armIdle(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.state === 'ready' && this.outbox.length === 0) void this.stop('idle');
    }, this.options.idleMs ?? IDLE_STOP_MS);
  }

  private openPrompt(
    fields: Omit<PromptEntry, 'kind' | 'seq' | 'at' | 'status'>,
    data: unknown,
  ): PromptEntry {
    const entry = this.add({ kind: 'prompt', ...fields, status: 'open' }) as PromptEntry;
    this.prompts.set(entry.id, { entry, data });
    if (this.state === 'busy') this.setState('waiting');
    return entry;
  }

  /** Answers an open prompt. The first answer wins. */
  answer(id: string, answer: PromptAnswer): 'ok' | 'not-found' | 'answered' {
    const open = this.prompts.get(id);
    if (!open || !this.driver) {
      return this.entries.some((entry) => entry.kind === 'prompt' && entry.id === id)
        ? 'answered'
        : 'not-found';
    }
    this.prompts.delete(id);
    const result = this.driver.answer(open, answer);
    open.entry.status = result.status;
    if (result.applied !== undefined) open.entry.applied = result.applied;
    this.update(open.entry);
    if (this.state === 'waiting' && this.prompts.size === 0) this.setState('busy');
    return 'ok';
  }

  /** Stops the current turn; the session stays usable. */
  interrupt(): boolean {
    if (this.state !== 'busy' && this.state !== 'waiting') return false;
    this.interrupted = true;
    this.driver?.interrupt([...this.prompts.values()]);
    this.cancelPrompts();
    if (this.state === 'waiting') this.setState('busy');
    return true;
  }

  private cancelPrompts(): void {
    for (const { entry } of this.prompts.values()) {
      entry.status = 'cancelled';
      this.update(entry);
    }
    this.prompts.clear();
  }

  private turnEnded(error?: string): void {
    const requestId = this.currentRequest;
    this.currentRequest = undefined;
    const usage = this.turnUsage;
    this.turnUsage = null;
    if (usage) this.usage = addUsage(this.usage, usage);
    const outcome = this.interrupted ? 'stopped' : error !== undefined ? 'error' : 'done';
    if (outcome === 'error') this.lastError = error!;
    this.add({
      kind: 'turn',
      outcome,
      ...(outcome === 'error' ? { error } : {}),
      ...(this.cost !== null ? { cost: this.cost } : {}),
      ...(usage ? { usage } : {}),
      ...(requestId !== undefined ? { requestId } : {}),
    });
    this.interrupted = false;
    this.cancelPrompts();
    if (this.state === 'busy' || this.state === 'waiting') {
      this.setState('ready');
      this.flush();
    }
  }

  /** Stops the process: close its input, then kill it after a grace period. */
  async stop(reason: StopReason = 'user'): Promise<void> {
    const child = this.child;
    if (!child || !this.running) return;
    this.stopping = reason;
    clearTimeout(this.idleTimer);
    this.driver?.close();
    child.stdin.end();
    this.killTimer = setTimeout(() => child.kill(), this.options.stopGraceMs ?? STOP_GRACE_MS);
    await this.exited;
  }

  /** Last-resort kill, for the server process exiting. */
  kill(): void {
    this.child?.kill();
  }

  private onExit(code: number | null): void {
    clearTimeout(this.killTimer);
    clearTimeout(this.idleTimer);
    this.driver?.close();
    this.child = null;
    this.cancelPrompts();
    this.outbox = [];
    if (this.stopping) {
      this.reason = this.stopping;
      this.add({
        kind: 'notice',
        text:
          this.stopping === 'idle'
            ? 'Session stopped after being idle for an hour.'
            : 'Session stopped.',
      });
      this.setState('stopped');
      return;
    }
    const detail = this.failure ?? (this.stderr.join('\n') || this.lastError);
    this.reason = detail || `The agent exited with code ${code ?? 'unknown'}.`;
    this.add({ kind: 'notice', text: `Session ended: ${this.reason}` });
    this.setState('ended');
  }

  private write(message: unknown): void {
    this.child?.stdin.write(`${JSON.stringify(message)}\n`);
  }
}
