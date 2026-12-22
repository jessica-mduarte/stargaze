import { acpModelOption, acpModels } from '../models.js';
import type { Entry, PromptAnswer } from '../session.js';
import { clip } from '../tool-summary.js';
import {
  addUsage,
  type AgentDriver,
  type AnswerResult,
  type DriverIO,
  isRecord,
  minus,
  type OpenPrompt,
  tokenCount,
  type TurnUsage,
} from './driver.js';
import { JsonRpc, type RpcError, str } from './jsonrpc.js';

/*
 * The Agent Client Protocol, version 1 (add-agent-choice design D5), spoken by
 * `cursor-agent acp` and `opencode acp`. Stargaze offers no file system and no terminal, so
 * the agent uses its own tools, as in its own terminal.
 */

export const ACP_PROTOCOL_VERSION = 1;
export const AUTH_REQUIRED = -32000;
export const ALWAYS_LABEL = 'always allow this (the agent decides where this is kept)';
export const NO_MODEL_CHOICE =
  'The agent offers no choice of model. Choose its default, then start the session again.';
export const LOGIN_HINT = 'Log in once in a terminal, then start the session again.';

const STOP_REASONS: Record<string, string> = {
  max_tokens: 'The agent reached its output limit.',
  max_turn_requests: 'The agent reached its limit of steps for one turn.',
  refusal: 'The agent refused to continue.',
  cancelled: 'The agent cancelled the turn.',
};

interface Option {
  optionId: string;
  kind: string;
}

interface PromptData {
  rpcId: string | number;
  allow?: string;
  always?: string;
  reject?: string;
}

export class AcpDriver implements AgentDriver {
  private readonly rpc: JsonRpc;
  private sessionId = '';
  /** The assistant entry being streamed, and its message id. */
  private message: { entry: Extract<Entry, { kind: 'assistant' }>; id: string } | null = null;
  private tools = new Map<string, Extract<Entry, { kind: 'tool' }>>();
  /** The turn's tokens, added up from `token_usage` updates; null when none came. */
  private usage: TurnUsage | null = null;

  constructor(
    private readonly io: DriverIO,
    readonly args: string[],
  ) {
    this.rpc = new JsonRpc(io, true);
  }

  open(): void {
    this.rpc.request(
      'initialize',
      {
        protocolVersion: ACP_PROTOCOL_VERSION,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'stargaze', version: this.io.clientVersion },
      },
      (result) => {
        const info = isRecord(result.agentInfo) ? result.agentInfo : {};
        if (typeof info.version === 'string') this.io.info({ version: info.version });
        this.rpc.request(
          'session/new',
          { cwd: this.io.root, mcpServers: [] },
          (session) => {
            this.sessionId = str(session.sessionId);
            const models = acpModels(session);
            this.io.info({ sessionId: this.sessionId || null, ...(models ? { models } : {}) });
            this.chooseModel(session);
          },
          (error) => this.io.fail(failure(error)),
        );
      },
      (error) => this.io.fail(failure(error)),
    );
  }

  /** Gives the new session the user's model, if any, before it takes a message. */
  private chooseModel(session: Record<string, unknown>): void {
    const value = this.io.model;
    if (!value) return this.io.ready();
    const option = acpModelOption(session);
    if (!option) return this.io.fail(NO_MODEL_CHOICE);
    this.rpc.request(
      'session/set_config_option',
      { sessionId: this.sessionId, configId: option.id, value },
      () => this.io.ready(),
      (error) => this.io.fail(failure(error)),
    );
  }

  close(): void {}

  send(text: string): void {
    this.message = null;
    this.usage = null;
    this.rpc.request(
      'session/prompt',
      { sessionId: this.sessionId, prompt: [{ type: 'text', text }] },
      (result) => {
        const reason = str(result.stopReason);
        // Older agents put the turn's usage on the response, with cached tokens apart.
        if (!this.usage && isRecord(result.usage)) this.usage = counts(result.usage);
        this.endTurn(
          reason === 'end_turn' || (reason === 'cancelled' && this.io.interrupted)
            ? undefined
            : (STOP_REASONS[reason] ?? `The turn ended: ${reason || 'unknown reason'}.`),
        );
      },
      (error) => this.endTurn(error.message),
    );
  }

  private endTurn(error?: string): void {
    this.message = null;
    this.tools.clear();
    if (this.usage) this.io.info({ usage: this.usage });
    this.io.turnEnded(error);
  }

  answer(prompt: OpenPrompt, answer: PromptAnswer): AnswerResult {
    const data = prompt.data as PromptData;
    if (answer.kind === 'deny') {
      this.select(data.rpcId, data.reject);
      return { status: 'denied' };
    }
    const always = answer.kind === 'allow' && answer.suggestion === 0 && data.always;
    this.select(data.rpcId, always ? data.always : (data.allow ?? data.always));
    return always ? { status: 'allowed', applied: ALWAYS_LABEL } : { status: 'allowed' };
  }

  /** Answers a permission request with an option, or as cancelled when there is none. */
  private select(rpcId: string | number, optionId: string | undefined): void {
    this.rpc.respond(rpcId, {
      outcome: optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' },
    });
  }

  interrupt(open: OpenPrompt[]): void {
    this.rpc.notify('session/cancel', { sessionId: this.sessionId });
    // The protocol requires every pending permission request to be answered as cancelled.
    for (const prompt of open) this.select((prompt.data as PromptData).rpcId, undefined);
  }

  line(text: string): void {
    this.rpc.line(text, {
      request: (id, method, params) => {
        if (method !== 'session/request_permission') return false;
        this.onPermission(id, params);
        return true;
      },
      notification: (method, params) => {
        if (method === 'session/update' && isRecord(params.update)) this.onUpdate(params.update);
      },
    });
  }

  private onUpdate(update: Record<string, unknown>): void {
    switch (update.sessionUpdate) {
      case 'agent_message_chunk': {
        const content = isRecord(update.content) ? update.content : {};
        if (content.type !== 'text') return;
        const chunk = str(content.text);
        const id = str(update.messageId);
        if (this.message && this.message.id === id) {
          this.message.entry.text += chunk;
          this.io.update(this.message.entry);
        } else if (chunk.trim()) {
          const entry = this.io.add({ kind: 'assistant', text: chunk });
          this.message = { entry: entry as Extract<Entry, { kind: 'assistant' }>, id };
        }
        return;
      }
      case 'tool_call': {
        this.message = null;
        const id = str(update.toolCallId);
        const entry = this.io.add({ kind: 'tool', text: toolTitle(update) });
        this.tools.set(id, entry as Extract<Entry, { kind: 'tool' }>);
        if (update.status === 'failed') this.markFailed(entry as Extract<Entry, { kind: 'tool' }>);
        return;
      }
      case 'tool_call_update': {
        const entry = this.tools.get(str(update.toolCallId));
        if (!entry) return;
        if (typeof update.title === 'string' && update.title && !entry.replaced) {
          entry.text = toolTitle(update);
          this.io.update(entry);
        }
        if (update.status === 'failed' && !this.io.interrupted) this.markFailed(entry);
        return;
      }
      case 'token_usage': {
        // One model call each, with cached tokens counted as input.
        if (!isRecord(update.usage)) return;
        const call = counts(update.usage);
        call.input = minus(minus(call.input, call.cacheRead), call.cacheWrite);
        this.usage = addUsage(this.usage, call);
        return;
      }
      default:
        // Thoughts, plans, commands and modes are not shown (design D5). `usage_update` is
        // about the context window, not the turn's tokens.
        return;
    }
  }

  private markFailed(entry: Extract<Entry, { kind: 'tool' }>): void {
    if (entry.error) return;
    entry.error = true;
    this.io.update(entry);
  }

  private onPermission(rpcId: string | number, params: Record<string, unknown>): void {
    const call = isRecord(params.toolCall) ? params.toolCall : {};
    const options = (Array.isArray(params.options) ? params.options : []).filter(
      (option): option is Option => isRecord(option) && typeof option.optionId === 'string',
    );
    const first = (kind: string) => options.find((option) => option.kind === kind)?.optionId;
    const data: PromptData = {
      rpcId,
      allow: first('allow_once'),
      always: first('allow_always'),
      reject: first('reject_once') ?? first('reject_always'),
    };
    const input = isRecord(call.rawInput) ? call.rawInput : {};
    this.io.prompt(
      {
        id: `acp-${rpcId}`,
        tool: str(call.kind) || 'tool',
        summary: toolTitle(call),
        input,
        // "Always" is a choice only when "once" is offered too; otherwise it is the allow.
        suggestions: data.allow && data.always ? [ALWAYS_LABEL] : [],
      },
      data,
    );
    // The card says what the tool would do; its line would read as if it had run.
    const line = this.tools.get(str(call.toolCallId));
    if (line) {
      line.replaced = true;
      this.io.update(line);
    }
  }
}

function toolTitle(call: Record<string, unknown>): string {
  const title = clip(str(call.title), 120);
  if (title) return title;
  const kind = str(call.kind);
  return kind && kind !== 'other' ? `Used a tool (${kind})` : 'Used a tool';
}

/** A protocol `usage` block's numbers, as sent. */
const counts = (usage: Record<string, unknown>): TurnUsage => ({
  input: tokenCount(usage.inputTokens),
  output: tokenCount(usage.outputTokens),
  cacheRead: tokenCount(usage.cachedReadTokens),
  cacheWrite: tokenCount(usage.cachedWriteTokens),
});

function failure(error: RpcError): string {
  return error.code === AUTH_REQUIRED ? `${error.message} ${LOGIN_HINT}` : error.message;
}
