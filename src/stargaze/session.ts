import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import type { Command } from './command.js';
import { permissionSummary, suggestionLabel, toolLine } from './tool-summary.js';

/*
 * The dashboard's Claude Code session (design D1–D3, D6): one long-lived `claude` process in
 * stream-json mode, started only when the user asks. Messages go in as the user's own
 * prompts; the stream comes back as a capped transcript of short entries; permission and
 * question prompts wait for the user's answer. The protocol shapes were verified against
 * Claude Code 2.1.352 (design, "Spike, task 1.2").
 */

export const SESSION_ARGS = [
  '-p',
  '--input-format',
  'stream-json',
  '--output-format',
  'stream-json',
  '--verbose',
  '--permission-prompt-tool',
  'stdio',
];

export const IDLE_STOP_MS = 60 * 60 * 1000;
export const MCP_WAIT_MS = 15_000;
export const MCP_POLL_MS = 1000;
export const STOP_GRACE_MS = 5000;
export const MAX_ENTRIES = 2000;
export const STDERR_LINES = 20;
export const DENY_MESSAGE = 'The user denied this in the Stargaze dashboard.';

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
        /** What each of Claude Code's broader choices would do, in words. */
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
        requestId?: number;
      }
    | { kind: 'notice'; text: string }
  );

/** An entry before the session gives it a number and a time. */
type NewEntry = Entry extends infer E ? (E extends Entry ? Omit<E, 'seq' | 'at'> : never) : never;

export interface SessionSnapshot {
  state: SessionState;
  sessionId: string | null;
  claudeVersion: string | null;
  permissionMode: string | null;
  startedAt: string | null;
  cost: number | null;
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
  command: Command;
  idleMs?: number;
  mcpWaitMs?: number;
  mcpPollMs?: number;
  stopGraceMs?: number;
  maxEntries?: number;
  now?: () => Date;
  spawnProcess?: typeof spawn;
}

/** A content block of an assistant or user line: only the fields Stargaze reads. */
interface Block {
  type?: string;
  text?: unknown;
  id?: unknown;
  name?: unknown;
  input?: Record<string, unknown>;
  is_error?: unknown;
  content?: unknown;
}

/** One stream-json line from Claude Code: only the fields Stargaze reads. */
interface Line {
  type?: string;
  subtype?: string;
  session_id?: string;
  permissionMode?: unknown;
  message?: { content?: unknown };
  request_id?: unknown;
  request?: {
    subtype?: string;
    tool_name?: unknown;
    input?: Record<string, unknown>;
    permission_suggestions?: unknown;
    tool_use_id?: unknown;
  };
  response?: { subtype?: string; request_id?: string; response?: Record<string, unknown> };
  total_cost_usd?: unknown;
  is_error?: unknown;
  result?: unknown;
}

const blocks = (content: unknown): Block[] => (Array.isArray(content) ? (content as Block[]) : []);

interface Outgoing {
  text: string;
  requestId?: number;
}

interface Pending {
  entry: Extract<Entry, { kind: 'prompt' }>;
  input: Record<string, unknown>;
  suggestions: unknown[];
}

/** One dashboard session. A stopped or ended session keeps its transcript; start() resets it. */
export class AgentSession {
  private child: ChildProcessWithoutNullStreams | null = null;
  private state: SessionState = 'none';
  private entries: Entry[] = [];
  private seq = 0;
  private sessionId: string | null = null;
  private claudeVersion: string | null = null;
  private permissionMode: string | null = null;
  private startedAt: string | null = null;
  private cost: number | null = null;
  private reason: string | null = null;
  private outbox: Outgoing[] = [];
  private currentRequest: number | undefined;
  private interrupted = false;
  private prompts = new Map<string, Pending>();
  /** This turn's tool lines by tool call id, so a permission prompt can replace its line. */
  private toolLines = new Map<string, Entry>();
  private stderr: string[] = [];
  private lastError: string | null = null;
  private stopping: StopReason | null = null;
  private idleTimer: NodeJS.Timeout | undefined;
  private mcpTimer: NodeJS.Timeout | undefined;
  private killTimer: NodeJS.Timeout | undefined;
  private controlSeq = 0;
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

  /** Whether a request can be handed to the session now or after the current turn. */
  get accepting(): boolean {
    return ['starting', 'ready', 'busy', 'waiting'].includes(this.state);
  }

  snapshot(after = 0): SessionSnapshot {
    return { ...this.status(), entries: this.entries.filter((entry) => entry.seq > after) };
  }

  private status(): Omit<SessionSnapshot, 'entries'> {
    return {
      state: this.state,
      sessionId: this.sessionId,
      claudeVersion: this.claudeVersion,
      permissionMode: this.permissionMode,
      startedAt: this.startedAt,
      cost: this.cost,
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

  /** Starts Claude Code. Throws when a session is already running. */
  start(): void {
    if (this.running) throw new Error('A session is already running.');
    this.reset();
    const { command, root } = this.options;
    const spawnProcess = this.options.spawnProcess ?? spawn;
    const child = spawnProcess(command.file, [...command.prefix, ...SESSION_ARGS], {
      cwd: root,
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams;
    this.child = child;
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
        if (line) this.handleLine(line);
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

    this.control({ subtype: 'initialize' });
    this.waitForMcp();
  }

  private reset(): void {
    this.entries = [];
    this.sessionId = null;
    this.claudeVersion = null;
    this.permissionMode = null;
    this.cost = null;
    this.reason = null;
    this.outbox = [];
    this.currentRequest = undefined;
    this.interrupted = false;
    this.prompts.clear();
    this.toolLines.clear();
    this.stderr = [];
    this.lastError = null;
    this.stopping = null;
  }

  /** Polls `mcp_status` until no server is pending, for at most mcpWaitMs (design D1). */
  private waitForMcp(): void {
    const deadline = Date.now() + (this.options.mcpWaitMs ?? MCP_WAIT_MS);
    const poll = () => {
      if (this.state !== 'starting') return;
      if (Date.now() >= deadline) return this.becomeReady();
      this.control({ subtype: 'mcp_status' }, (response) => {
        const servers = (response?.mcpServers ?? []) as { status?: string }[];
        if (servers.every((server) => server.status !== 'pending')) this.becomeReady();
        else this.mcpTimer = setTimeout(poll, this.options.mcpPollMs ?? MCP_POLL_MS);
      });
    };
    poll();
  }

  private becomeReady(): void {
    clearTimeout(this.mcpTimer);
    if (this.state !== 'starting') return;
    this.setState('ready');
    this.flush();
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
    this.write({ type: 'user', message: { role: 'user', content: next.text } });
    this.setState('busy');
  }

  private armIdle(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.state === 'ready' && this.outbox.length === 0) void this.stop('idle');
    }, this.options.idleMs ?? IDLE_STOP_MS);
  }

  /** Answers an open prompt. The first answer wins. */
  answer(id: string, answer: PromptAnswer): 'ok' | 'not-found' | 'answered' {
    const pending = this.prompts.get(id);
    if (!pending) {
      return this.entries.some((entry) => entry.kind === 'prompt' && entry.id === id)
        ? 'answered'
        : 'not-found';
    }
    this.prompts.delete(id);
    const { entry, input, suggestions } = pending;
    if (answer.kind === 'deny') {
      this.respond(id, { behavior: 'deny', message: DENY_MESSAGE });
      entry.status = 'denied';
    } else if (answer.kind === 'answers') {
      this.respond(id, { behavior: 'allow', updatedInput: { ...input, answers: answer.answers } });
      entry.status = 'answered';
    } else {
      const chosen = answer.suggestion === undefined ? undefined : suggestions[answer.suggestion];
      this.respond(id, {
        behavior: 'allow',
        updatedInput: input,
        ...(chosen !== undefined ? { updatedPermissions: [chosen] } : {}),
      });
      entry.status = 'allowed';
      if (chosen !== undefined) entry.applied = entry.suggestions[answer.suggestion!];
    }
    this.update(entry);
    if (this.state === 'waiting' && this.prompts.size === 0) this.setState('busy');
    return 'ok';
  }

  /** Stops the current turn; the session stays usable. */
  interrupt(): boolean {
    if (this.state !== 'busy' && this.state !== 'waiting') return false;
    this.interrupted = true;
    this.control({ subtype: 'interrupt' });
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

  /** Stops the process: close its input, then kill it after a grace period. */
  async stop(reason: StopReason = 'user'): Promise<void> {
    const child = this.child;
    if (!child || !this.running) return;
    this.stopping = reason;
    clearTimeout(this.idleTimer);
    clearTimeout(this.mcpTimer);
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
    clearTimeout(this.mcpTimer);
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
    const detail = this.stderr.join('\n') || this.lastError;
    this.reason = detail || `Claude Code exited with code ${code ?? 'unknown'}.`;
    this.add({ kind: 'notice', text: `Session ended: ${this.reason}` });
    this.setState('ended');
  }

  private write(message: unknown): void {
    this.child?.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private respond(requestId: string, response: unknown): void {
    this.write({
      type: 'control_response',
      response: { subtype: 'success', request_id: requestId, response },
    });
  }

  private controlCallbacks = new Map<
    string,
    (response: Record<string, unknown> | undefined) => void
  >();

  private control(
    request: Record<string, unknown>,
    callback?: (response: Record<string, unknown> | undefined) => void,
  ): void {
    const id = `stargaze-${++this.controlSeq}`;
    if (callback) this.controlCallbacks.set(id, callback);
    this.write({ type: 'control_request', request_id: id, request });
  }

  private handleLine(line: string): void {
    let message: Line;
    try {
      message = JSON.parse(line) as Line;
    } catch {
      return; // Not a protocol line; ignored (design D2).
    }
    switch (message.type) {
      case 'system':
        if (message.subtype === 'init') this.sessionId = message.session_id ?? this.sessionId;
        if (message.subtype === 'status' && typeof message.permissionMode === 'string') {
          this.permissionMode = message.permissionMode;
          this.emit({ type: 'state', snapshot: this.status() });
        }
        return;
      case 'assistant':
        return this.onAssistant(blocks(message.message?.content));
      case 'user':
        return this.onToolResults(blocks(message.message?.content));
      case 'control_request':
        return this.onControlRequest(message);
      case 'control_response': {
        const response = message.response ?? {};
        const id = response.request_id ?? '';
        const callback = this.controlCallbacks.get(id);
        this.controlCallbacks.delete(id);
        if (response.subtype === 'success' && response.response?.claude_code_version) {
          this.claudeVersion = String(response.response.claude_code_version);
          if (typeof response.response.current_permission_mode === 'string')
            this.permissionMode = response.response.current_permission_mode;
        }
        callback?.(response.subtype === 'success' ? response.response : undefined);
        return;
      }
      case 'result':
        return this.onResult(message);
      default:
        return;
    }
  }

  private onAssistant(content: Block[]): void {
    for (const block of content) {
      if (block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
        this.add({ kind: 'assistant', text: block.text });
      } else if (block.type === 'tool_use' && typeof block.name === 'string') {
        if (block.name === 'AskUserQuestion') continue; // Shown as its prompt instead.
        const line = this.add({
          kind: 'tool',
          text: toolLine(this.options.root, block.name, block.input),
        });
        if (typeof block.id === 'string') this.toolLines.set(block.id, line);
      }
    }
  }

  private onToolResults(content: Block[]): void {
    for (const block of content) {
      if (block.type !== 'tool_result' || block.is_error !== true) continue;
      const text = Array.isArray(block.content)
        ? (block.content as { text?: string }[]).map((part) => part.text ?? '').join(' ')
        : String(block.content ?? '');
      if (this.interrupted || text === DENY_MESSAGE) continue; // Already shown.
      this.add({ kind: 'tool', text: text.split('\n')[0]!.slice(0, 200), error: true });
    }
  }

  private onControlRequest(message: Line): void {
    const request = message.request ?? {};
    const id = String(message.request_id);
    if (request.subtype !== 'can_use_tool') {
      // Hooks and other host features are not offered; answer so the turn never blocks.
      this.write({
        type: 'control_response',
        response: { subtype: 'error', request_id: id, error: 'Not supported by Stargaze.' },
      });
      return;
    }
    const tool = String(request.tool_name ?? 'tool');
    const input = request.input ?? {};
    const suggestions = Array.isArray(request.permission_suggestions)
      ? (request.permission_suggestions as unknown[])
      : [];
    const questions =
      tool === 'AskUserQuestion' && Array.isArray(input.questions)
        ? (input.questions as Question[])
        : undefined;
    const entry = this.add({
      kind: 'prompt',
      id,
      tool,
      summary: permissionSummary(this.options.root, tool, input),
      input,
      suggestions: suggestions.map(suggestionLabel),
      ...(questions ? { questions } : {}),
      status: 'open',
    }) as Extract<Entry, { kind: 'prompt' }>;
    this.prompts.set(id, { entry, input, suggestions });
    // Claude Code names the tool before asking; the card now says it, so the line would
    // read as if the tool had already run.
    const line = this.toolLines.get(String(request.tool_use_id));
    if (line?.kind === 'tool') {
      line.replaced = true;
      this.update(line);
    }
    if (this.state === 'busy') this.setState('waiting');
  }

  private onResult(message: Line): void {
    this.toolLines.clear();
    if (typeof message.total_cost_usd === 'number') this.cost = message.total_cost_usd;
    this.sessionId = message.session_id ?? this.sessionId;
    const requestId = this.currentRequest;
    this.currentRequest = undefined;
    const outcome = this.interrupted
      ? 'stopped'
      : message.is_error === true || message.subtype !== 'success'
        ? 'error'
        : 'done';
    const error =
      outcome === 'error' ? String(message.result ?? message.subtype ?? 'error') : undefined;
    if (error) this.lastError = error;
    this.add({
      kind: 'turn',
      outcome,
      ...(error ? { error } : {}),
      ...(this.cost !== null ? { cost: this.cost } : {}),
      ...(requestId !== undefined ? { requestId } : {}),
    });
    this.interrupted = false;
    this.cancelPrompts();
    if (this.state === 'busy' || this.state === 'waiting') {
      this.setState('ready');
      this.flush();
    }
  }
}
