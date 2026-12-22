import {
  DEFAULT_LANE,
  type Lane,
  nextLaneId,
  readLanes,
  type SavedLane,
  writeLanes,
} from '../core/lanes.js';
import { AGENTS, type AgentId, isAgentId } from '../stargaze/agents.js';
import type { Command } from '../stargaze/command.js';
import type { LaneTarget } from '../stargaze/dispatch.js';
import { type ModelChoice, sameChoice } from '../stargaze/model-defaults.js';
import { delegatedTo } from '../stargaze/parts.js';
import type { AgentSession, SessionSnapshot, StartOptions } from '../stargaze/session.js';
import { HttpError } from './router.js';
import { NO_SESSION, parseModel } from './session.js';

/*
 * The lanes with their sessions (add-agent-lanes D1, D2): at most one session per lane, made
 * on the lane's first start and kept for its transcript. The lanes file is read on each use:
 * one small file, so it is always current.
 */

/** What `GET /api/lanes` sends. */
export interface LanesOverview {
  /** Whether the project has a lanes file; without one, the browser remembers the agent. */
  defined: boolean;
  lanes: {
    id: string;
    agent: AgentId | null;
    model?: string;
    session: Omit<SessionSnapshot, 'entries'>;
  }[];
  /** Why the lanes file could not be used. */
  problem?: string;
}

export class LaneSessions {
  private readonly sessions = new Map<string, AgentSession>();

  constructor(
    private readonly root: string,
    /** An agent's program, or null when it is not installed. */
    private readonly command: (agent: AgentId) => Command | null,
    private readonly create: (lane: string, options: StartOptions) => AgentSession,
  ) {}

  /**
   * The lanes of the file, then any lane removed from it by hand while its session runs: that
   * session must still be shown, counted and stoppable.
   */
  private lanes(): Lane[] {
    const { lanes } = readLanes(this.root);
    const left = [...this.sessions]
      .filter(([id, session]) => session.running && !lanes.some((lane) => lane.id === id))
      .map(([id, session]) => ({ id, ...choiceOf(session) }));
    return [...lanes, ...left];
  }

  private lane(id: string): Lane {
    const lane = this.lanes().find((candidate) => candidate.id === id);
    if (!lane) throw new HttpError(404, `No lane named "${id}"`);
    return lane;
  }

  overview(): LanesOverview {
    const read = readLanes(this.root);
    return {
      defined: read.defined,
      lanes: this.lanes().map((lane) => {
        // A copy: the snapshot of a lane never started is one shared object.
        const status: Partial<SessionSnapshot> = { ...this.snapshot(lane.id, Infinity) };
        delete status.entries;
        return { ...lane, session: status as Omit<SessionSnapshot, 'entries'> };
      }),
      ...(!read.defined && read.problem ? { problem: read.problem } : {}),
    };
  }

  /** The lanes that have a session, in their order, for delivery and waiting reasons. */
  targets(): LaneTarget[] {
    return this.lanes().flatMap(({ id }) => {
      const session = this.sessions.get(id);
      if (!session) return [];
      const { agent, model } = choiceOf(session);
      return [{ id, session, runs: agent ? { agent, ...(model ? { model } : {}) } : undefined }];
    });
  }

  /** The requests the agents are working on. */
  requestIds(): number[] {
    return this.targets().flatMap(({ session }) => session.requestId ?? []);
  }

  snapshot(id: string, after = 0): SessionSnapshot {
    this.lane(id);
    return this.sessions.get(id)?.snapshot(after) ?? NO_SESSION;
  }

  /** The lane's session, or undefined before its first start. */
  session(id: string): AgentSession | undefined {
    this.lane(id);
    return this.sessions.get(id);
  }

  /** The lane's session, or 409 when none runs. */
  running(id: string): AgentSession {
    const session = this.session(id);
    if (!session?.accepting) throw new HttpError(409, 'No session is running');
    return session;
  }

  /** Starts the lane's agent; `chosen` counts only for a lane without one of its own. */
  start(id: string, chosen: ModelChoice): SessionSnapshot {
    const lane = this.lane(id);
    const { agent, model } = lane.agent ? { ...lane, agent: lane.agent } : chosen;
    if (this.sessions.get(id)?.running) throw new HttpError(409, 'A session is already running');
    const options = { agent, model, command: this.installed(agent) };
    let session = this.sessions.get(id);
    if (!session) {
      session = this.create(id, options);
      this.sessions.set(id, session);
    }
    session.start(options);
    return session.snapshot();
  }

  /**
   * Starts a lane that runs `choice` (add-request-models D5): a stopped one that has it, or a new
   * one. Nothing when one runs already, so two clicks start one lane. A project without a lanes
   * file whose lane is stopped starts that one, and no file is written.
   */
  startChoice(choice: ModelChoice): void {
    this.installed(choice.agent);
    const isRunning = (id: string) => this.sessions.get(id)?.running ?? false;
    if (this.targets().some(({ id, runs }) => isRunning(id) && runs && sameChoice(runs, choice))) {
      return;
    }
    const { defined, lanes } = readLanes(this.root);
    const stopped = lanes.find(
      (lane) => !isRunning(lane.id) && (!defined || sameChoice(lane, choice)),
    );
    this.start(stopped?.id ?? this.append(choice), choice);
  }

  /** Starts the stopped lane a delegated request waits for; nothing when it runs already. */
  startLane(id: string): void {
    const { agent } = this.lane(id);
    if (this.sessions.get(id)?.running) return;
    if (!agent) throw new HttpError(409, `Choose an agent for ${id} first`);
    this.start(id, { agent });
  }

  private installed(agent: AgentId): Command {
    const command = this.command(agent);
    if (!command) throw new HttpError(503, AGENTS[agent].notFound);
    return command;
  }

  /**
   * Adds a lane: `{ agent, model? }`. The first time, `first` and `firstModel` are what the
   * browser remembers for the lane the project already has, unless that lane's session runs: then it is that one.
   */
  add(body: unknown): LanesOverview {
    const { agent, model, first, firstModel } = record(body);
    const added = { agent: parseLaneAgent(agent), ...parseModel(model) };
    this.installed(added.agent);
    this.append(added, first, firstModel);
    return this.overview();
  }

  /** Writes one more lane and returns its id. */
  private append(added: ModelChoice, first?: unknown, firstModel?: unknown): string {
    const lanes = this.saved(() => {
      const session = this.sessions.get(DEFAULT_LANE.id);
      const running = session?.running ? choiceOf(session) : null;
      if (running?.agent) return { ...running, agent: running.agent };
      if (first === undefined) throw new HttpError(400, 'Choose an agent for the first lane');
      const chosen = { agent: parseLaneAgent(first), ...parseModel(firstModel) };
      this.installed(chosen.agent);
      return chosen;
    });
    const ids = [...lanes, ...this.lanes()].map((lane) => lane.id);
    const id = nextLaneId(ids);
    writeLanes(this.root, [...lanes, { id, ...added }]);
    return id;
  }

  /** Gives a lane another agent or model: `{ agent, model? }`; its default without one. */
  change(id: string, body: unknown): LanesOverview {
    const { agent: name, model } = record(body);
    const chosen = { agent: parseLaneAgent(name), ...parseModel(model) };
    const lanes = this.stopped(id, 'change its agent or model');
    this.installed(chosen.agent);
    writeLanes(
      this.root,
      lanes.map((lane) => (lane.id === id ? { id, ...chosen } : lane)),
    );
    return this.overview();
  }

  /** Removes a lane with its conversation, unless a delegated request still needs it. */
  remove(id: string): LanesOverview {
    this.lane(id);
    if (this.lanes().length === 1) throw new HttpError(409, 'The last lane cannot be removed');
    const lanes = this.stopped(id, 'remove the lane');
    const [request] = delegatedTo(this.root, id);
    if (request) {
      throw new HttpError(
        409,
        `Request #${request.id} still has tasks for this lane. Cancel it first, then remove the lane`,
      );
    }
    writeLanes(
      this.root,
      lanes.filter((lane) => lane.id !== id),
    );
    this.sessions.delete(id);
    return this.overview();
  }

  /**
   * The lanes to write back. Refused when the file cannot be read, because writing would lose
   * what it holds. Without a file, `firstChoice` gives the agent and model of the one lane there is.
   */
  private saved(firstChoice: () => ModelChoice): SavedLane[] {
    const read = readLanes(this.root);
    if (read.defined) return read.lanes;
    if (read.problem) throw new HttpError(409, `${read.problem}. Fix the file first.`);
    return [{ id: read.lanes[0].id, ...firstChoice() }];
  }

  /** The lanes to write back, once the lane exists and its session does not run. */
  private stopped(id: string, action: string): SavedLane[] {
    this.lane(id);
    if (this.sessions.get(id)?.running) {
      throw new HttpError(409, `Stop the session first, then ${action}`);
    }
    return this.saved(() => {
      throw new HttpError(409, 'This is the only lane; its agent is chosen when it starts');
    });
  }

  /** Stops every session and waits until their processes ended. */
  async stopAll(): Promise<void> {
    await Promise.all([...this.sessions.values()].map((session) => session.stop('shutdown')));
  }

  /** Last-resort kill, for the server process exiting. */
  killAll(): void {
    for (const session of this.sessions.values()) session.kill();
  }
}

/** What a running or finished session runs, as a lane has it. */
function choiceOf(session: AgentSession): Omit<Lane, 'id'> {
  const { agent, model } = session.snapshot(Infinity);
  return { agent, ...(model ? { model } : {}) };
}

function record(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Expected { "agent": string }');
  }
  return body as Record<string, unknown>;
}

function parseLaneAgent(value: unknown): AgentId {
  if (!isAgentId(value)) throw new HttpError(400, 'Unknown agent');
  return value;
}
