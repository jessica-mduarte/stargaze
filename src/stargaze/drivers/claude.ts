import type { Entry, Question } from '../session.js';
import { claudeModels } from '../models.js';
import { permissionSummary, suggestionLabel, toolLine } from '../tool-summary.js';
import {
  type AgentDriver,
  type AnswerResult,
  type DriverIO,
  isRecord,
  type OpenPrompt,
  tokenCount,
} from './driver.js';
import type { PromptAnswer } from '../session.js';

/*
 * Claude Code in stream-json mode (add-dashboard-session, design D1–D3): one `claude -p`
 * process, user messages in, a stream of assistant, tool and result lines out, and
 * `control_request` prompts answered with `control_response`. The protocol shapes were
 * verified against Claude Code 2.1.352 (add-dashboard-session design, "Spike, task 1.2").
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

export const MCP_WAIT_MS = 15_000;
export const MCP_POLL_MS = 1000;
export const DENY_MESSAGE = 'The user denied this in the Stargaze dashboard.';

export interface ClaudeTimings {
  mcpWaitMs?: number;
  mcpPollMs?: number;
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
  usage?: unknown;
  is_error?: unknown;
  result?: unknown;
}

interface PromptData {
  input: Record<string, unknown>;
  suggestions: unknown[];
}

/** Prompts that are the user's decision each time, never a tool to trust for the session. */
const ALWAYS_ASK = ['AskUserQuestion', 'ExitPlanMode'];

/**
 * The agent's own suggestions plus one that allows the whole tool until the session ends,
 * unless the agent already offers exactly that. Nothing is saved to a settings file.
 */
function withSessionAllow(tool: string, suggestions: unknown[]): unknown[] {
  if (ALWAYS_ASK.includes(tool)) return suggestions;
  const offered = suggestions.some(
    (item) =>
      isRecord(item) &&
      item.type === 'addRules' &&
      item.behavior === 'allow' &&
      item.destination === 'session' &&
      Array.isArray(item.rules) &&
      item.rules.some((rule) => isRecord(rule) && rule.toolName === tool && !rule.ruleContent),
  );
  if (offered) return suggestions;
  return [
    ...suggestions,
    {
      type: 'addRules',
      rules: [{ toolName: tool }],
      behavior: 'allow',
      destination: 'session',
    },
  ];
}

const blocks = (content: unknown): Block[] => (Array.isArray(content) ? (content as Block[]) : []);

export class ClaudeDriver implements AgentDriver {
  readonly args: string[];
  /** This turn's tool lines by tool call id, so a permission prompt can replace its line. */
  private toolLines = new Map<string, Entry>();
  private mcpTimer: NodeJS.Timeout | undefined;
  private controlSeq = 0;
  private controlCallbacks = new Map<
    string,
    (response: Record<string, unknown> | undefined) => void
  >();

  constructor(
    private readonly io: DriverIO,
    private readonly timings: ClaudeTimings = {},
  ) {
    this.args = io.model ? [...SESSION_ARGS, '--model', io.model] : SESSION_ARGS;
  }

  open(): void {
    this.control({ subtype: 'initialize' }, (response) => {
      const models = claudeModels(response);
      if (models) this.io.info({ models });
    });
    this.waitForMcp();
  }

  close(): void {
    clearTimeout(this.mcpTimer);
  }

  /** Polls `mcp_status` until no server is pending, for at most mcpWaitMs (design D1). */
  private waitForMcp(): void {
    const deadline = Date.now() + (this.timings.mcpWaitMs ?? MCP_WAIT_MS);
    const poll = () => {
      if (this.io.state !== 'starting') return;
      if (Date.now() >= deadline) return this.io.ready();
      this.control({ subtype: 'mcp_status' }, (response) => {
        const servers = (response?.mcpServers ?? []) as { status?: string }[];
        if (servers.every((server) => server.status !== 'pending')) this.io.ready();
        else this.mcpTimer = setTimeout(poll, this.timings.mcpPollMs ?? MCP_POLL_MS);
      });
    };
    poll();
  }

  send(text: string): void {
    this.io.write({ type: 'user', message: { role: 'user', content: text } });
  }

  answer(prompt: OpenPrompt, answer: PromptAnswer): AnswerResult {
    const { entry } = prompt;
    const { input, suggestions } = prompt.data as PromptData;
    if (answer.kind === 'deny') {
      this.respond(entry.id, { behavior: 'deny', message: DENY_MESSAGE });
      return { status: 'denied' };
    }
    if (answer.kind === 'answers') {
      this.respond(entry.id, {
        behavior: 'allow',
        updatedInput: { ...input, answers: answer.answers },
      });
      return { status: 'answered' };
    }
    const chosen = answer.suggestion === undefined ? undefined : suggestions[answer.suggestion];
    this.respond(entry.id, {
      behavior: 'allow',
      updatedInput: input,
      ...(chosen !== undefined ? { updatedPermissions: [chosen] } : {}),
    });
    return chosen !== undefined
      ? { status: 'allowed', applied: entry.suggestions[answer.suggestion!] }
      : { status: 'allowed' };
  }

  interrupt(): void {
    // Claude Code cancels its own open prompts when interrupted.
    this.control({ subtype: 'interrupt' });
  }

  private respond(requestId: string, response: unknown): void {
    this.io.write({
      type: 'control_response',
      response: { subtype: 'success', request_id: requestId, response },
    });
  }

  private control(
    request: Record<string, unknown>,
    callback?: (response: Record<string, unknown> | undefined) => void,
  ): void {
    const id = `stargaze-${++this.controlSeq}`;
    if (callback) this.controlCallbacks.set(id, callback);
    this.io.write({ type: 'control_request', request_id: id, request });
  }

  line(text: string): void {
    let message: Line;
    try {
      message = JSON.parse(text) as Line;
    } catch {
      return; // Not a protocol line; ignored (design D2).
    }
    switch (message.type) {
      case 'system':
        if (message.subtype === 'init' && message.session_id)
          this.io.info({ sessionId: message.session_id });
        if (message.subtype === 'status' && typeof message.permissionMode === 'string') {
          this.io.info({ permissionMode: message.permissionMode });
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
          const mode = response.response.current_permission_mode;
          this.io.info({
            version: String(response.response.claude_code_version),
            ...(typeof mode === 'string' ? { permissionMode: mode } : {}),
          });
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
        this.io.add({ kind: 'assistant', text: block.text });
      } else if (block.type === 'tool_use' && typeof block.name === 'string') {
        if (block.name === 'AskUserQuestion') continue; // Shown as its prompt instead.
        const line = this.io.add({
          kind: 'tool',
          text: toolLine(this.io.root, block.name, block.input),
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
      if (this.io.interrupted || text === DENY_MESSAGE) continue; // Already shown.
      this.io.add({ kind: 'tool', text: text.split('\n')[0]!.slice(0, 200), error: true });
    }
  }

  private onControlRequest(message: Line): void {
    const request = message.request ?? {};
    const id = String(message.request_id);
    if (request.subtype !== 'can_use_tool') {
      // Hooks and other host features are not offered; answer so the turn never blocks.
      this.io.write({
        type: 'control_response',
        response: { subtype: 'error', request_id: id, error: 'Not supported by Stargaze.' },
      });
      return;
    }
    const tool = String(request.tool_name ?? 'tool');
    const input = request.input ?? {};
    const suggestions = withSessionAllow(
      tool,
      Array.isArray(request.permission_suggestions)
        ? (request.permission_suggestions as unknown[])
        : [],
    );
    const questions =
      tool === 'AskUserQuestion' && Array.isArray(input.questions)
        ? (input.questions as Question[])
        : undefined;
    this.io.prompt(
      {
        id,
        tool,
        summary: permissionSummary(this.io.root, tool, input),
        input,
        suggestions: suggestions.map(suggestionLabel),
        ...(questions ? { questions } : {}),
      },
      { input, suggestions } satisfies PromptData,
    );
    // Claude Code names the tool before asking; the card now says it, so the line would
    // read as if the tool had already run.
    const line = this.toolLines.get(String(request.tool_use_id));
    if (line?.kind === 'tool') {
      line.replaced = true;
      this.io.update(line);
    }
  }

  private onResult(message: Line): void {
    this.toolLines.clear();
    const usage = message.usage;
    this.io.info({
      ...(message.session_id ? { sessionId: message.session_id } : {}),
      ...(typeof message.total_cost_usd === 'number' ? { cost: message.total_cost_usd } : {}),
      ...(isRecord(usage)
        ? {
            usage: {
              input: tokenCount(usage.input_tokens),
              output: tokenCount(usage.output_tokens),
              cacheRead: tokenCount(usage.cache_read_input_tokens),
              cacheWrite: tokenCount(usage.cache_creation_input_tokens),
            },
          }
        : {}),
    });
    const failed = message.is_error === true || message.subtype !== 'success';
    this.io.turnEnded(failed ? String(message.result ?? message.subtype ?? 'error') : undefined);
  }
}
