import type { Entry, PromptAnswer } from '../session.js';
import { clip, projectPath } from '../tool-summary.js';
import {
  type AgentDriver,
  type AnswerResult,
  type DriverIO,
  isRecord,
  minus,
  type OpenPrompt,
  tokenCount,
} from './driver.js';
import { JsonRpc, str } from './jsonrpc.js';

/*
 * The Codex app-server protocol (add-agent-choice design D6), spoken by `codex app-server`:
 * JSONL without the `jsonrpc` field. Codex's own approval and sandbox settings apply.
 */

export const SESSION_LABEL = 'allow it for the rest of this session';
export const CODEX_LOGIN =
  'The agent is not logged in. Log in once in a terminal with "codex login", then start the ' +
  'session again.';

/** The approval requests and the decisions each takes (current names, then the older ones). */
const APPROVALS: Record<
  string,
  { kind: 'command' | 'edit'; allow: string; session: string; deny: string; cancel: string }
> = {
  'item/commandExecution/requestApproval': {
    kind: 'command',
    allow: 'accept',
    session: 'acceptForSession',
    deny: 'decline',
    cancel: 'cancel',
  },
  'item/fileChange/requestApproval': {
    kind: 'edit',
    allow: 'accept',
    session: 'acceptForSession',
    deny: 'decline',
    cancel: 'cancel',
  },
  execCommandApproval: {
    kind: 'command',
    allow: 'approved',
    session: 'approved_for_session',
    deny: 'denied',
    cancel: 'abort',
  },
  applyPatchApproval: {
    kind: 'edit',
    allow: 'approved',
    session: 'approved_for_session',
    deny: 'denied',
    cancel: 'abort',
  },
};

interface PromptData {
  rpcId: string | number;
  method: string;
}

type ToolEntry = Extract<Entry, { kind: 'tool' }>;
type AssistantEntry = Extract<Entry, { kind: 'assistant' }>;

export class CodexDriver implements AgentDriver {
  private readonly rpc: JsonRpc;
  private threadId = '';
  private turnId = '';
  private messages = new Map<string, AssistantEntry>();
  private tools = new Map<string, ToolEntry>();
  /** File paths of each file change item, for its approval card. */
  private changes = new Map<string, string[]>();
  /** The thread's running token total: the latest one, and the one when the turn started. */
  private total: Record<string, unknown> | null = null;
  private totalBefore: Record<string, unknown> | null = null;

  constructor(
    private readonly io: DriverIO,
    readonly args: string[],
  ) {
    this.rpc = new JsonRpc(io, false);
  }

  open(): void {
    this.rpc.request(
      'initialize',
      { clientInfo: { name: 'stargaze', title: 'Stargaze', version: this.io.clientVersion } },
      (result) => {
        const agent = str(result.userAgent);
        if (agent) this.io.info({ version: agent });
        this.rpc.notify('initialized', {});
        this.rpc.request(
          'account/read',
          { refreshToken: false },
          (account) => {
            if (account.account === null && account.requiresOpenaiAuth === true) {
              return this.io.fail(CODEX_LOGIN);
            }
            this.startThread();
          },
          // An older Codex without account/read: the first turn reports any login problem.
          () => this.startThread(),
        );
      },
      (error) => this.io.fail(error.message),
    );
  }

  private startThread(): void {
    this.rpc.request(
      'thread/start',
      { cwd: this.io.root, ...(this.io.model ? { model: this.io.model } : {}) },
      (result) => {
        const thread = isRecord(result.thread) ? result.thread : {};
        this.threadId = str(thread.id);
        this.io.info({ sessionId: this.threadId || null });
        this.io.ready();
      },
      (error) => this.io.fail(error.message),
    );
  }

  close(): void {}

  send(text: string): void {
    this.turnId = '';
    this.totalBefore = this.total;
    this.rpc.request(
      'turn/start',
      { threadId: this.threadId, input: [{ type: 'text', text }] },
      (result) => {
        const turn = isRecord(result.turn) ? result.turn : {};
        this.turnId = str(turn.id) || this.turnId;
      },
      (error) => this.endTurn(error.message),
    );
  }

  private endTurn(error?: string): void {
    this.messages.clear();
    this.tools.clear();
    this.changes.clear();
    this.reportUsage();
    this.io.turnEnded(error);
  }

  /**
   * The turn's tokens: how much the thread's total grew. The notification's `last` covers
   * only the latest model call, and one turn makes a call per round of tools.
   */
  private reportUsage(): void {
    const { total, totalBefore } = this;
    if (!total || total === totalBefore) return;
    const grown = (field: string) =>
      minus(tokenCount(total[field]), tokenCount(totalBefore?.[field]));
    const cacheRead = grown('cachedInputTokens');
    this.io.info({
      usage: {
        // Codex counts cached tokens as input; its own terminal shows them apart.
        input: minus(grown('inputTokens'), cacheRead),
        output: grown('outputTokens'),
        cacheRead,
        cacheWrite: grown('cacheWriteInputTokens'),
      },
    });
  }

  answer(prompt: OpenPrompt, answer: PromptAnswer): AnswerResult {
    const { rpcId, method } = prompt.data as PromptData;
    const decisions = APPROVALS[method]!;
    if (answer.kind === 'deny') {
      this.rpc.respond(rpcId, { decision: decisions.deny });
      return { status: 'denied' };
    }
    const session = answer.kind === 'allow' && answer.suggestion === 0;
    this.rpc.respond(rpcId, { decision: session ? decisions.session : decisions.allow });
    return session ? { status: 'allowed', applied: SESSION_LABEL } : { status: 'allowed' };
  }

  interrupt(open: OpenPrompt[]): void {
    for (const prompt of open) {
      const { rpcId, method } = prompt.data as PromptData;
      this.rpc.respond(rpcId, { decision: APPROVALS[method]!.cancel });
    }
    this.rpc.request(
      'turn/interrupt',
      { threadId: this.threadId, turnId: this.turnId },
      () => {},
      () => {},
    );
  }

  line(text: string): void {
    this.rpc.line(text, {
      request: (id, method, params) => {
        if (!APPROVALS[method]) return false;
        this.onApproval(id, method, params);
        return true;
      },
      notification: (method, params) => this.onNotification(method, params),
    });
  }

  private onNotification(method: string, params: Record<string, unknown>): void {
    const item = isRecord(params.item) ? params.item : {};
    switch (method) {
      case 'turn/started': {
        const turn = isRecord(params.turn) ? params.turn : {};
        this.turnId = str(turn.id) || this.turnId;
        return;
      }
      case 'thread/tokenUsage/updated': {
        const usage = isRecord(params.tokenUsage) ? params.tokenUsage : {};
        if (str(params.threadId) === this.threadId && isRecord(usage.total)) {
          this.total = usage.total;
        }
        return;
      }
      case 'item/agentMessage/delta': {
        const id = str(params.itemId);
        const delta = str(params.delta);
        const entry = this.messages.get(id);
        if (entry) {
          entry.text += delta;
          this.io.update(entry);
        } else if (delta.trim()) {
          this.messages.set(id, this.io.add({ kind: 'assistant', text: delta }) as AssistantEntry);
        }
        return;
      }
      case 'item/started':
        return this.onItemStarted(item);
      case 'item/completed':
        return this.onItemCompleted(item);
      case 'turn/completed': {
        const turn = isRecord(params.turn) ? params.turn : {};
        const error = isRecord(turn.error) ? str(turn.error.message) : '';
        if (turn.status === 'failed') return this.endTurn(error || 'The turn failed.');
        if (turn.status === 'interrupted' && !this.io.interrupted) {
          return this.endTurn('The agent interrupted the turn.');
        }
        return this.endTurn();
      }
      default:
        return;
    }
  }

  private toolText(item: Record<string, unknown>): string | null {
    switch (item.type) {
      case 'commandExecution':
        return `Ran ${clip(commandText(item.command))}`;
      case 'fileChange': {
        const paths = this.paths(item);
        return `Edited ${paths.join(', ') || 'files'}`;
      }
      case 'mcpToolCall':
        return `Used ${[str(item.server), str(item.tool)].filter(Boolean).join(' ')}`;
      default:
        return null;
    }
  }

  private paths(item: Record<string, unknown>): string[] {
    const changes = Array.isArray(item.changes) ? item.changes : [];
    const paths = changes
      .map((change) => (isRecord(change) ? projectPath(this.io.root, str(change.path)) : ''))
      .filter(Boolean);
    if (paths.length) this.changes.set(str(item.id), paths);
    return paths.length ? paths : (this.changes.get(str(item.id)) ?? []);
  }

  private onItemStarted(item: Record<string, unknown>): void {
    const text = this.toolText(item);
    if (!text) return;
    this.tools.set(str(item.id), this.io.add({ kind: 'tool', text }) as ToolEntry);
  }

  private onItemCompleted(item: Record<string, unknown>): void {
    const id = str(item.id);
    if (item.type === 'agentMessage') {
      const text = str(item.text);
      const entry = this.messages.get(id);
      if (entry && text && entry.text !== text) {
        entry.text = text;
        this.io.update(entry);
      } else if (!entry && text.trim()) {
        this.messages.set(id, this.io.add({ kind: 'assistant', text }) as AssistantEntry);
      }
      return;
    }
    const entry = this.tools.get(id);
    if (entry && item.status === 'failed' && !entry.error && !this.io.interrupted) {
      entry.error = true;
      this.io.update(entry);
    }
  }

  private onApproval(rpcId: string | number, method: string, params: Record<string, unknown>) {
    const kind = APPROVALS[method]!.kind;
    const itemId = str(params.itemId) || str(params.callId);
    const reason = str(params.reason);
    const summary =
      kind === 'command'
        ? `Run ${clip(commandText(params.command), 120)}`
        : `Edit ${this.changes.get(itemId)?.join(', ') || 'files'}`;
    this.io.prompt(
      {
        id: `codex-${rpcId}`,
        tool: kind,
        summary: reason ? `${summary} (${clip(reason, 80)})` : summary,
        input: params,
        suggestions: [SESSION_LABEL],
      },
      { rpcId, method } satisfies PromptData,
    );
    const line = this.tools.get(itemId);
    if (line) {
      line.replaced = true;
      this.io.update(line);
    }
  }
}

/** A command as Codex sends it: a string, or the argument list of a process. */
function commandText(command: unknown): string {
  if (Array.isArray(command)) return command.map(String).join(' ');
  return str(command);
}
