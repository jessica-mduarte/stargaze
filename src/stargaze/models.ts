import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { AGENTS, type AgentId } from './agents.js';
import { type Command, spawnArgs } from './command.js';
import { type DriverIO, isRecord, parseLine } from './drivers/driver.js';
import { JsonRpc, str } from './drivers/jsonrpc.js';

/*
 * The models an agent offers (add-lane-models D1-D3), always as the agent itself reports them:
 * from the handshake of a running session, or from a short process that is only asked for its
 * list. No message is sent, so no tokens are used. Null means the agent did not say.
 */

export interface AgentModel {
  /** What the agent is given to choose it. */
  id: string;
  /** The name shown. */
  name: string;
}

export const LIST_TIMEOUT_MS = 10_000;

/** A name that can be passed to a program: one line, and never read as an option. */
export const isModelId = (value: unknown): value is string =>
  typeof value === 'string' && /^[^-\s\p{Cc}][^\p{Cc}]{0,199}$/u.test(value);

function models(list: unknown, read: (item: Record<string, unknown>) => [unknown, unknown]) {
  if (!Array.isArray(list)) return null;
  const found = list.filter(isRecord).flatMap((item): AgentModel[] => {
    const [id, name] = read(item);
    return isModelId(id) ? [{ id, name: str(name) || id }] : [];
  });
  return found.length > 0 ? found : null;
}

/** Claude Code's `initialize` answer; its "default" entry is "Agent's default" here. */
export const claudeModels = (response: Record<string, unknown> | undefined) =>
  models(response?.models, (item) => [
    item.value === 'default' ? null : item.value,
    item.displayName,
  ]);

/** The ACP model selector among a session's `configOptions`. */
export function acpModelOption(result: Record<string, unknown>) {
  const options = Array.isArray(result.configOptions) ? result.configOptions : [];
  return options.filter(isRecord).find((option) => option.category === 'model');
}

export function acpModels(result: Record<string, unknown>) {
  const options = acpModelOption(result)?.options;
  if (!Array.isArray(options)) return null;
  // Either a flat list or a list of groups.
  const flat = options.flatMap((item: unknown) =>
    isRecord(item) && Array.isArray(item.options) ? (item.options as unknown[]) : [item],
  );
  return models(flat, (item) => [item.value, item.name]);
}

/** Only the handshake: no hooks, no MCP servers, nothing kept on disk. */
export const CLAUDE_LIST_ARGS = [
  '-p',
  '--input-format',
  'stream-json',
  '--output-format',
  'stream-json',
  '--verbose',
  '--no-session-persistence',
  '--strict-mcp-config',
  '--settings',
  '{"disableAllHooks":true}',
];

type Io = Pick<DriverIO, 'write' | 'root' | 'clientVersion'>;
type Done = (models: AgentModel[] | null) => void;

/** Sends the questions; returns what reads each line of the answer. */
function ask(agent: AgentId, io: Io, done: Done): (line: string) => void {
  const { protocol } = AGENTS[agent];
  if (protocol === 'claude') {
    io.write({
      type: 'control_request',
      request_id: 'models',
      request: { subtype: 'initialize' },
    });
    return (line) => {
      const message = parseLine(line);
      if (message?.type !== 'control_response' || !isRecord(message.response)) return;
      const { response } = message.response;
      done(claudeModels(isRecord(response) ? response : undefined));
    };
  }
  const rpc = new JsonRpc(io, protocol === 'acp');
  const failed = () => done(null);
  const clientInfo = { name: 'stargaze', title: 'Stargaze', version: io.clientVersion };
  if (protocol === 'codex') {
    const found: AgentModel[] = [];
    const page = (cursor: string | null) =>
      rpc.request(
        'model/list',
        cursor ? { cursor } : {},
        (result) => {
          found.push(...(models(result.data, (item) => [item.model, item.displayName]) ?? []));
          const next = str(result.nextCursor);
          if (next) page(next);
          else done(found.length > 0 ? found : null);
        },
        failed,
      );
    rpc.request(
      'initialize',
      { clientInfo },
      () => {
        rpc.notify('initialized', {});
        page(null);
      },
      failed,
    );
  } else {
    rpc.request(
      'initialize',
      {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo,
      },
      (result) => {
        const agentCan = isRecord(result.agentCapabilities) ? result.agentCapabilities : {};
        const session = isRecord(agentCan.sessionCapabilities) ? agentCan.sessionCapabilities : {};
        // Without it only `session/new` tells, and that would leave an empty session behind.
        if (!isRecord(session.options)) return done(null);
        rpc.request('session/options', { cwd: io.root }, (found) => done(acpModels(found)), failed);
      },
      failed,
    );
  }
  return (line) => rpc.line(line, { request: () => false, notification: () => {} });
}

/** What each agent offers, asked at most once at a time and kept while the server runs. */
export class ModelLists {
  private readonly known = new Map<AgentId, AgentModel[]>();
  private readonly asking = new Map<AgentId, Promise<AgentModel[] | null>>();
  private readonly children = new Set<ChildProcessWithoutNullStreams>();

  constructor(
    private readonly root: string,
    private readonly clientVersion: string,
    private readonly timeoutMs = LIST_TIMEOUT_MS,
  ) {}

  /** Learned from a running session. */
  learn(agent: AgentId, found: AgentModel[]): void {
    this.known.set(agent, found);
  }

  /** The name of one of the agent's models, when its list is known. */
  nameOf(agent: AgentId, id: string): string | undefined {
    return this.known.get(agent)?.find((model) => model.id === id)?.name;
  }

  /** The agent's models; starts its program for a moment unless they are known. */
  async list(agent: AgentId, command: Command): Promise<AgentModel[] | null> {
    const known = this.known.get(agent);
    if (known) return known;
    let asked = this.asking.get(agent);
    if (!asked) {
      asked = this.run(agent, command).finally(() => this.asking.delete(agent));
      this.asking.set(agent, asked);
    }
    const found = await asked;
    if (found && !this.known.has(agent)) this.known.set(agent, found);
    return this.known.get(agent) ?? null;
  }

  private run(agent: AgentId, command: Command): Promise<AgentModel[] | null> {
    return new Promise((resolve) => {
      const { protocol, args } = AGENTS[agent];
      const run = spawnArgs(command, protocol === 'claude' ? CLAUDE_LIST_ARGS : args);
      const child = spawn(run.file, run.args, {
        cwd: this.root,
        shell: false,
        windowsHide: true,
        windowsVerbatimArguments: run.windowsVerbatimArguments,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.children.add(child);
      const done: Done = (found) => {
        clearTimeout(timer);
        resolve(found);
        // Closing its input ends the agent; the kill is for one that stays.
        child.stdin.end();
        setTimeout(() => child.kill(), 2000).unref();
      };
      const timer = setTimeout(() => done(null), this.timeoutMs);
      const closed = () => {
        this.children.delete(child);
        done(null);
      };
      child.on('error', closed);
      child.on('close', closed);
      child.stdin.on('error', () => {}); // It may exit before a write lands.
      child.stderr.resume();
      const io: Io = {
        root: this.root,
        clientVersion: this.clientVersion,
        write: (message) => child.stdin.write(`${JSON.stringify(message)}\n`),
      };
      const read = ask(agent, io, done);
      let buffer = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        const lines = (buffer + chunk).split('\n');
        buffer = lines.pop()!;
        for (const line of lines) if (line.trim()) read(line);
      });
    });
  }

  /** Ends any program still being asked. */
  killAll(): void {
    for (const child of this.children) child.kill();
  }
}
