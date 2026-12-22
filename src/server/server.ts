import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, sep } from 'node:path';
import {
  ProjectReader,
  type ChangeModel,
  type ProjectModel,
  type ReadOptions,
  type Scope,
} from '../core/project.js';
import { groupsOf, phaseWithoutReview, readGroups, type PhaseLookup } from '../core/groups.js';
import { OPENSPEC_DIR } from '../core/root.js';
import { healthProblems } from '../core/health.js';
import { readDocument } from './documents.js';
import {
  changeStatus,
  commentFromPage,
  decideFromPage,
  readJsonBody,
  readOptionalJsonBody,
  readReviews,
} from './reviews.js';
import { eventsHandler } from './events.js';
import { createSessionToken, injectToken, isAllowedHost, isAllowedRequest } from './guard.js';
import { HttpError, Router, sendJson, type RouteContext } from './router.js';
import { watchProject, type ProjectWatcher, type WatchOptions } from './watcher.js';
import { findGitProject } from '../stargaze/git-checkpoint.js';
import { LogService } from '../stargaze/log-service.js';
import { readChangeLog, searchLogs } from './logs.js';
import {
  agentStatus,
  continuePaused,
  createImplement,
  parseDecides,
  parseDiscusses,
  existingRequest,
  listRequests,
  parseModelDefaults,
  parseMove,
  parseNewRequest,
  parseReplace,
  usableDefaults,
} from './requests.js';
import { parseContinueAnyway, parseGateSettings, passGate } from './gates.js';
import { readGateSettings, writeGateSettings } from '../stargaze/gates.js';
import { readModelDefaults, writeModelDefaults } from '../stargaze/model-defaults.js';
import { completeSessionRequests, deliverQueued } from '../stargaze/dispatch.js';
import { nextPart, pauseInterrupted } from '../stargaze/parts.js';
import type { Command } from '../stargaze/command.js';
import { findOpenSpecCli, type OpenSpecCli } from '../stargaze/openspec-cli.js';
import {
  AgentSession,
  type SessionEvent,
  type SessionOptions,
  type SessionState,
} from '../stargaze/session.js';
import { LaneSessions } from './lanes.js';
import { parseAfter, parseAgent, parseChoice, parseAnswer, parseMessage } from './session.js';
import { AGENTS, type AgentId, findAgent, installedAgents } from '../stargaze/agents.js';
import { type AgentModel, ModelLists } from '../stargaze/models.js';
import { runArchive } from './archive.js';
import { runInit } from './setup.js';
import { runValidate } from './validate.js';
import { usageOverview } from './usage.js';
import { recordSessionUsage } from '../stargaze/usage.js';
import {
  type AgentRequest,
  cancelRequest,
  createRequest,
  moveRequest,
  readRequest,
  updateRequest,
} from '../stargaze/requests.js';
import { dependencyWarnings, passDependencies, saveWorkOrder, workOrder } from './work-order.js';

/** Loopback only: the dashboard is never reachable from another machine. */
export const HOST = '127.0.0.1';

export interface ServerOptions extends ReadOptions {
  /**
   * Project root: the folder that contains `openspec/`, or, in setup mode, the folder where
   * OpenSpec can be set up (design D1 of add-project-onboarding).
   */
  root: string;
  /** Folder with the built web app (`dist/web`). */
  webDir: string;
  version: string;
  /** Adds routes; used by tests (for example a POST route to exercise the guard). */
  extraRoutes?: (router: Router) => void;
  /** Watch `openspec/` for changes once listening. Off unless given. */
  watch?: WatchOptions | boolean;
  /** Interval of the keep-alive comment on `/api/events` (default 25 s). */
  keepAliveMs?: number;
  /** Home folder that holds the session connection (default: the user's; tests). */
  home?: string;
  /** How long a stopped turn may take to end before a discussion is refused (tests). */
  stopTurnMs?: number;
  /** Pause between deliveries of several queued requests (tests). */
  deliveryGapMs?: number;
  /** The OpenSpec CLI to run (tests); found on each use by default. */
  openspecCli?: OpenSpecCli | null;
  /** Time limit of a CLI action (default 2 minutes). */
  cliTimeoutMs?: number;
  /** The Claude Code program for the dashboard session (tests); found on start by default. */
  claudeCli?: Command | null;
  /** Each agent's program (tests); null for one that is not installed. Found by default. */
  agentCommands?: Partial<Record<AgentId, Command | null>>;
  /** How long an agent may take to list its models (tests). */
  modelListTimeoutMs?: number;
  /** Session timings (tests). */
  session?: Pick<SessionOptions, 'idleMs' | 'mcpWaitMs' | 'mcpPollMs' | 'stopGraceMs'>;
}

/** What `POST /api/models` sends: each installed agent's models, null when it gave none. */
export interface ModelsOverview {
  models: Partial<Record<AgentId, AgentModel[] | null>>;
}

export interface StargazeServer {
  server: Server;
  /** The session token the page sends with every state-changing request. */
  token: string;
  /** The current project model. */
  model(): ProjectModel;
  /** Re-reads what the scopes name (everything by default) and tells the listeners. */
  refresh(scopes?: Scope[]): void;
  /** Registers a listener for model invalidations; returns a function that removes it. */
  onInvalidate(listener: (scopes: Scope[]) => void): () => void;
  /** Starts listening on 127.0.0.1 and resolves with the port in use. */
  listen(port: number): Promise<number>;
  /**
   * Starts implementation logging: catches up on tasks completed while no dashboard ran,
   * then logs each task completion. The first git checkpoint runs in the background;
   * the returned promise resolves when it is done. Call it after the address is shown;
   * calling it again returns the same promise.
   */
  startLogs(onError: (error: unknown) => void): Promise<void>;
  close(): Promise<void>;
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/**
 * Project APIs, refused while the folder has no `openspec/`. Setup, health, events, the
 * agent list (the setup page's picker) and the static page stay available.
 */
const SETUP_BLOCKED = /^\/api\/(?!setup(?:\/|$|\?)|health(?:$|\?)|events(?:$|\?)|agents(?:$|\?))/;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  // The font and icon licenses that ship with them.
  '.txt': 'text/plain; charset=utf-8',
};

/** A change as the list endpoints send it: without tasks, deltas and files, plus its current section. */
export function listItem(change: ChangeModel) {
  const item: Partial<ChangeModel> = { ...change };
  delete item.tasks;
  delete item.deltas;
  delete item.files;
  return { ...item, currentSection: change.currentTask?.section ?? null };
}

/** How many requirements a change adds, modifies, removes and renames, and in how many specs. */
export function specImpact(change: ChangeModel) {
  const sum = (count: (delta: ChangeModel['deltas'][number]) => number) =>
    change.deltas.reduce((total, delta) => total + count(delta), 0);
  return {
    specs: change.deltas.length,
    added: sum((delta) => delta.added.length),
    modified: sum((delta) => delta.modified.length),
    removed: sum((delta) => delta.removed.length),
    renamed: sum((delta) => delta.renamed.length),
  };
}

/** An agent asked to stop normally ends its turn at once. */
const STOP_TURN_MS = 10_000;

export function createStargazeServer(options: ServerOptions): StargazeServer {
  const reader = new ProjectReader(options.root, options);
  const listeners = new Set<(scopes: Scope[]) => void>();
  let watcher: ProjectWatcher | undefined;
  let logs: LogService | undefined;
  let logsStarted: Promise<void> | undefined;
  const refresh = (scopes: Scope[]) => {
    reader.refresh(scopes);
    if (logs && scopes.some((scope) => scope === '*' || scope.startsWith('change:'))) {
      void logs.update(reader.model.changes);
    }
    for (const listener of listeners) listener(scopes);
  };

  /** An active change's phase, which needs its review state. */
  const phaseOf: PhaseLookup = (member) => {
    const change = reader.model.changes.find((candidate) => candidate.id === member.id);
    return change ? changeStatus(options.root, change).phase : phaseWithoutReview(member);
  };
  /** The groups file, read on each request: one small file, so it is always current. */
  const groups = (lookup: PhaseLookup = phaseOf) => readGroups(options.root, reader.model, lookup);
  /** A change with the ids of the groups it belongs to, and its spec impact for the split hint. */
  const withGroups = (change: ChangeModel) => ({
    ...change,
    groups: groupsOf(groups().groups, change.id),
    impact: specImpact(change),
  });
  /** An active change for its page: with groups, impact, phase, gates and skip mark. */
  const activeChange = (change: ChangeModel) => ({
    ...withGroups(change),
    ...changeStatus(options.root, change),
  });

  const findChange = (list: ChangeModel[], id: string | undefined) => {
    const change = list.find((candidate) => candidate.id === id);
    if (!change) throw new HttpError(404, `No change named "${id}"`);
    return change;
  };

  const sessionListeners = new Set<(lane: string, event: SessionEvent) => void>();
  const killSessions = () => lanes.killAll();
  const killSessionsOnExit = () => {
    process.off('exit', killSessions);
    process.once('exit', killSessions);
  };

  const send = () =>
    deliverQueued(options.root, options.home, options.deliveryGapMs, lanes.targets());
  /** Sends queued requests to the lanes or the connected session, then tells the page. */
  const deliver = async () => {
    await send();
    refresh(['requests']);
  };
  /**
   * Sends what can start now that a request no longer holds it back. Only to a lane: a terminal
   * session gets a queued request when the user sends one, never because another one ended.
   */
  const wakeLanes = () => {
    if (!lanes.targets().some(({ session }) => session.free)) return;
    send().then(
      (sent) => sent.length > 0 && refresh(['requests']),
      (error) => console.error(`A queued request was not sent: ${(error as Error).message}`),
    );
  };
  /** A file change: requests are also taken, finished and cancelled by other processes. */
  const onFiles = (scopes: Scope[]) => {
    refresh(scopes);
    if (scopes.includes('requests')) wakeLanes();
  };

  /**
   * A new state of a session changes why the queued requests wait, so the page reads them
   * again; and when its request ended, or the session did, others may start in any free lane.
   */
  const followSession = (followed: AgentSession) => {
    let last: SessionState | undefined;
    followed.subscribe((event) => {
      if (event.type !== 'state' || event.snapshot.state === last) return;
      last = event.snapshot.state;
      refresh(['requests']);
      if (last === 'ready' || last === 'stopped' || last === 'ended') wakeLanes();
    });
  };

  /** An agent's program: the test's, or looked up now (design D2: no cache, no process). */
  const agentCommand = (id: AgentId): Command | null => {
    const given = options.agentCommands?.[id];
    if (given !== undefined) return given;
    if (id === 'claude' && options.claudeCli !== undefined) return options.claudeCli;
    return findAgent(id, options.root);
  };

  const models = new ModelLists(options.root, options.version, options.modelListTimeoutMs);
  const killModelLists = () => models.killAll();
  const killModelListsOnExit = () => {
    process.off('exit', killModelLists);
    process.once('exit', killModelLists);
  };
  /**
   * Saves the name of the request's model with it, asking the agent for its list when that is not
   * known yet. Only for a request just sent: showing requests never starts a program.
   */
  const nameModel = async ({ id, model: choice }: AgentRequest) => {
    const command = choice?.model && agentCommand(choice.agent);
    if (!choice?.model || !command) return;
    killModelListsOnExit();
    await models.list(choice.agent, command);
    const modelName = models.nameOf(choice.agent, choice.model);
    if (modelName && updateRequest(options.root, id, { modelName })) refresh(['requests']);
  };

  const lanes = new LaneSessions(options.root, agentCommand, (lane, { agent, command }) => {
    const session = new AgentSession({
      root: options.root,
      command,
      agent,
      clientVersion: options.version,
      onModels: (id, found) => models.learn(id, found),
      ...options.session,
    });
    session.subscribe((event) => {
      for (const listener of sessionListeners) listener(lane, event);
    });
    recordSessionUsage(options.root, session, (error) =>
      console.error(`Token use was not recorded: ${(error as Error).message}`),
    );
    completeSessionRequests(options.root, (listener) => session.subscribe(listener));
    followSession(session);
    return session;
  });

  /**
   * Stops the turn of an implement request that waits on a question, and resolves once it is
   * paused, so that its discussion does not wait for it (add-design-handoff D4).
   */
  const stopToDiscuss = async ({ id, lane }: AgentRequest) => {
    const session = lane === undefined ? undefined : lanes.session(lane);
    const asking =
      session?.requestId === id &&
      session
        .snapshot()
        .entries.some(
          (entry) => entry.kind === 'prompt' && entry.status === 'open' && entry.questions,
        );
    if (!session || !asking) {
      throw new HttpError(409, `Request #${id} waits on no question now; nothing was sent`);
    }
    await new Promise<void>((resolve, reject) => {
      const done = () => {
        clearTimeout(timer);
        unsubscribe();
      };
      const timer = setTimeout(() => {
        done();
        reject(new HttpError(409, 'The agent did not stop; nothing was sent'));
      }, options.stopTurnMs ?? STOP_TURN_MS);
      // Subscribed after `completeSessionRequests`, so the request is paused by now.
      const unsubscribe = session.subscribe(() => {
        if (readRequest(options.root, id)?.state === 'sent') return;
        done();
        resolve();
      });
      session.interrupt();
    });
  };

  const openspecCli = () =>
    options.openspecCli !== undefined ? options.openspecCli : findOpenSpecCli(options.root);
  /** One CLI action at a time. */
  let cliRunning = false;

  /** Setup mode: the folder has no `openspec/` yet. Read from disk on each check. */
  const inSetup = () => !existsSync(join(options.root, OPENSPEC_DIR));
  /** Watch options once listening; the watcher starts when `openspec/` exists. */
  let watchWanted: WatchOptions | undefined;
  /** Leaves setup mode once `openspec/` exists: re-reads the project and starts watching. */
  const activate = async (afterSetup: boolean) => {
    if (inSetup() || watcher || !watchWanted) return;
    watcher = watchProject(options.root, onFiles, watchWanted);
    await watcher.ready;
    // Files written before the watcher was ready (by `openspec init`) are read here.
    if (afterSetup) refresh(['*']);
  };
  let projectSeen = !inSetup();
  /** Whether the project exists now; the first time it does, the model is read again. */
  const projectReady = () => {
    if (inSetup()) return false;
    if (!projectSeen) {
      projectSeen = true;
      reader.refresh(['*']);
      void activate(true);
    }
    return true;
  };

  const token = createSessionToken();
  let ownOrigin = '';
  let ownPort = 0;

  const router = new Router();
  options.extraRoutes?.(router);
  router
    .get('/api/health', ({ res }) =>
      sendJson(res, 200, { ok: true, root: options.root, version: options.version }),
    )
    .get('/api/setup', ({ res }) =>
      sendJson(res, 200, {
        setup: !projectReady(),
        folder: options.root,
        cli: openspecCli() !== null,
      }),
    )
    .post('/api/setup/init', async ({ req, res }) => {
      const agent = parseAgent(await readOptionalJsonBody(req));
      if (projectReady()) throw new HttpError(409, 'OpenSpec is already set up in this folder');
      const cli = openspecCli();
      if (!cli) throw new HttpError(503, 'The OpenSpec CLI was not found.');
      if (cliRunning) throw new HttpError(409, 'An OpenSpec action is already running');
      cliRunning = true;
      try {
        const result = await runInit(
          options.root,
          cli,
          options.cliTimeoutMs,
          AGENTS[agent].openspecTool,
        );
        // A failed run may still have created openspec/; the page follows the folder.
        projectReady();
        sendJson(res, 200, result);
      } finally {
        cliRunning = false;
      }
    })
    .get('/api/project', ({ res }) => {
      const statuses = new Map(
        reader.model.changes.map((change) => [change.id, changeStatus(options.root, change)]),
      );
      const all = groups(
        (member) => statuses.get(member.id)?.phase ?? phaseWithoutReview(member),
      ).groups;
      sendJson(res, 200, {
        name: reader.model.name,
        store: reader.model.store,
        steering: reader.model.context !== '',
        summary: reader.model.summary,
        changes: reader.model.changes.map((change) => ({
          ...listItem(change),
          ...statuses.get(change.id)!,
          groups: groupsOf(all, change.id),
          impact: specImpact(change),
        })),
        warnings: reader.model.warnings,
      });
    })
    .get('/api/project-health', ({ res }) =>
      sendJson(res, 200, { problems: healthProblems(reader.model) }),
    )
    .get('/api/groups', ({ res }) => sendJson(res, 200, groups()))
    .get('/api/groups/:id', ({ res, params }) => {
      const group = groups().groups.find((candidate) => candidate.id === params.id);
      if (!group) throw new HttpError(404, `No group named "${params.id}"`);
      sendJson(res, 200, group);
    })
    .get('/api/changes/:id', ({ res, params }) =>
      sendJson(res, 200, activeChange(findChange(reader.model.changes, params.id))),
    )
    .get('/api/changes/:id/reviews', ({ res, params }) =>
      sendJson(res, 200, readReviews(options.root, findChange(reader.model.changes, params.id))),
    )
    .post('/api/changes/:id/reviews/decision', async ({ req, res, params }) => {
      const change = findChange(reader.model.changes, params.id);
      const reviews = decideFromPage(options.root, change, await readJsonBody(req));
      refresh([`reviews:${change.id}`]);
      sendJson(res, 200, reviews);
    })
    .post('/api/changes/:id/reviews/comment', async ({ req, res, params }) => {
      const change = findChange(reader.model.changes, params.id);
      const reviews = commentFromPage(options.root, change, await readJsonBody(req));
      refresh([`reviews:${change.id}`]);
      sendJson(res, 200, reviews);
    })
    .get('/api/changes/:id/log', ({ res, params }) =>
      sendJson(res, 200, readChangeLog(options.root, findChange(reader.model.changes, params.id))),
    )
    .get('/api/logs', ({ res, url }) =>
      sendJson(
        res,
        200,
        searchLogs(
          options.root,
          [...reader.model.changes, ...reader.model.archived],
          url.searchParams.get('q') ?? '',
          url.searchParams.get('change') || null,
        ),
      ),
    )
    .get('/api/usage', ({ res, url }) =>
      sendJson(
        res,
        200,
        usageOverview(
          options.root,
          [...reader.model.changes, ...reader.model.archived],
          url.searchParams.get('change') || null,
        ),
      ),
    )
    .get('/api/agent', async ({ res }) =>
      sendJson(res, 200, await agentStatus(options.root, options.home)),
    )
    .get('/api/requests', async ({ res, url }) =>
      sendJson(
        res,
        200,
        await listRequests(
          options.root,
          url.searchParams.get('change') || null,
          lanes.targets(),
          options.home,
          ({ agent, model }) => (agent && model ? models.nameOf(agent, model) : undefined),
        ),
      ),
    )
    .post('/api/requests', async ({ req, res }) => {
      const body = await readJsonBody(req);
      const request = parseNewRequest(options.root, body, (id) =>
        findChange(reader.model.changes, id),
      );
      const bound = parseDecides(options.root, body, request, lanes.targets());
      if (bound) {
        // Its conversation decides the model.
        request.bound = bound;
        delete request.model;
      }
      let discussed = parseDiscusses(options.root, body, request);
      if (discussed?.state === 'sent') {
        await stopToDiscuss(discussed);
        discussed = parseDiscusses(options.root, body, request);
      }
      const { model } = request;
      const modelName = model?.model && models.nameOf(model.agent, model.model);
      if (modelName) request.modelName = modelName;
      const implement = () => {
        const change = findChange(reader.model.changes, request.change!);
        const consent = parseContinueAnyway(body);
        return createImplement(
          options.root,
          request,
          lanes.requestIds(),
          parseReplace(body),
          () => {
            passDependencies(options.root, reader.model, change.name);
            if (passGate(options.root, change, 'implement', consent)) {
              refresh([`gates:${change.id}`]);
            }
          },
        );
      };
      const created =
        request.kind === 'implement' ? implement() : createRequest(options.root, request);
      if (!modelName) {
        nameModel(created).catch((error) =>
          console.error(`A model's name was not saved: ${(error as Error).message}`),
        );
      }
      if (discussed) {
        updateRequest(options.root, discussed.id, { discussion: { request: created.id } });
      }
      await deliver();
      const warnings = dependencyWarnings(options.root, reader.model, request);
      sendJson(res, 201, {
        ...(readRequest(options.root, created.id) ?? created),
        ...(warnings.length > 0 ? { warnings } : {}),
      });
    })
    .post('/api/requests/:id/cancel', ({ res, params }) => {
      const { id } = existingRequest(options.root, params.id!);
      const cancelled = cancelRequest(options.root, id);
      if (!cancelled) throw new HttpError(409, `Request ${id} has started or finished already`);
      refresh(['requests']);
      wakeLanes();
      sendJson(res, 200, cancelled);
    })
    .post('/api/requests/:id/move', async ({ req, res, params }) => {
      const to = parseMove(await readJsonBody(req));
      const { id } = existingRequest(options.root, params.id!);
      const moved = moveRequest(options.root, id, to);
      if (!moved) throw new HttpError(409, `Request #${id} has already started or finished.`);
      refresh(['requests']);
      wakeLanes();
      sendJson(res, 200, moved);
    })
    .get('/api/priorities', ({ res }) => sendJson(res, 200, workOrder(options.root, reader.model)))
    .post('/api/priorities', async ({ req, res }) => {
      const saved = saveWorkOrder(options.root, reader.model, await readJsonBody(req));
      refresh(['priorities']);
      sendJson(res, 200, saved);
    })
    .post('/api/requests/:id/resend', async ({ res, params }) => {
      const request = existingRequest(options.root, params.id!, true);
      await deliver();
      sendJson(res, 200, readRequest(options.root, request.id) ?? request);
    })
    // The plan approval gate ran when the request was sent; it runs again only for another plan.
    .post('/api/requests/:id/continue', async ({ req, res, params }) => {
      const consent = parseContinueAnyway(await readOptionalJsonBody(req));
      const { id } = existingRequest(options.root, params.id!);
      const continued = continuePaused(options.root, id, (request) => {
        const change = findChange(reader.model.changes, request.change!);
        if (passGate(options.root, change, 'implement', consent)) refresh([`gates:${change.id}`]);
      });
      refresh(['requests']);
      wakeLanes();
      sendJson(res, 200, continued);
    })
    .post('/api/requests/:id/start-lane', ({ res, params }) => {
      const request = existingRequest(options.root, params.id!, true);
      const { id, model } = request;
      if (request.options.delegate) {
        const next = nextPart(options.root, request);
        if (!next || next === 'done') throw new HttpError(409, `Request #${id} has no next part`);
        lanes.startLane(next.lane);
      } else if (model) lanes.startChoice(model);
      else throw new HttpError(409, `Request #${id} goes to any free lane`);
      killSessionsOnExit();
      refresh(['lanes', 'requests']);
      sendJson(res, 200, lanes.overview());
    })
    .get('/api/lanes', ({ res }) => sendJson(res, 200, lanes.overview()))
    .post('/api/lanes', async ({ req, res }) => {
      const overview = lanes.add(await readJsonBody(req));
      refresh(['lanes']);
      sendJson(res, 201, overview);
    })
    .post('/api/lanes/:lane', async ({ req, res, params }) => {
      const overview = lanes.change(params.lane!, await readJsonBody(req));
      refresh(['lanes']);
      sendJson(res, 200, overview);
    })
    .post('/api/lanes/:lane/remove', ({ res, params }) => {
      const overview = lanes.remove(params.lane!);
      refresh(['lanes']);
      sendJson(res, 200, overview);
    })
    .get('/api/session/:lane', ({ res, url, params }) =>
      sendJson(res, 200, lanes.snapshot(params.lane!, parseAfter(url.searchParams.get('after')))),
    )
    .get('/api/agents', ({ res }) =>
      sendJson(res, 200, { agents: installedAgents(options.root, agentCommand) }),
    )
    // A POST, behind the guard, because it may start programs (add-lane-models D3).
    .post('/api/models', async ({ res }) => {
      killModelListsOnExit();
      const installed = installedAgents(options.root, agentCommand).filter(
        (agent) => agent.installed,
      );
      const lists = await Promise.all(
        installed.map(async ({ id }) => {
          const command = agentCommand(id);
          return [id, command && (await models.list(id, command))] as const;
        }),
      );
      sendJson(res, 200, { models: Object.fromEntries(lists) } satisfies ModelsOverview);
    })
    .get('/api/models/defaults', ({ res }) => sendJson(res, 200, readModelDefaults(options.root)))
    .post('/api/models/defaults', async ({ req, res }) => {
      const change = parseModelDefaults(await readJsonBody(req));
      const defaults = usableDefaults(writeModelDefaults(options.root, change));
      refresh(['models']);
      sendJson(res, 200, defaults);
    })
    .post('/api/session/:lane/start', async ({ req, res, params }) => {
      const chosen = parseChoice(await readOptionalJsonBody(req));
      const snapshot = lanes.start(params.lane!, chosen);
      killSessionsOnExit();
      // Requests queued before the session started go to it once it is ready.
      sendJson(res, 200, snapshot);
    })
    .post('/api/session/:lane/stop', async ({ res, params }) => {
      const session = lanes.running(params.lane!);
      await session.stop('user');
      sendJson(res, 200, session.snapshot());
    })
    .post('/api/session/:lane/message', async ({ req, res, params }) => {
      const text = parseMessage(await readJsonBody(req));
      lanes.running(params.lane!).send(text);
      sendJson(res, 202, { ok: true });
    })
    .post('/api/session/:lane/interrupt', ({ res, params }) => {
      if (!lanes.running(params.lane!).interrupt()) {
        throw new HttpError(409, 'No turn is running');
      }
      sendJson(res, 202, { ok: true });
    })
    .post('/api/session/:lane/prompts/:id', async ({ req, res, params }) => {
      const answer = parseAnswer(await readJsonBody(req));
      const result = lanes.session(params.lane!)?.answer(params.id!, answer) ?? 'not-found';
      if (result === 'not-found') throw new HttpError(404, 'No such prompt');
      if (result === 'answered') throw new HttpError(409, 'This prompt was already answered');
      sendJson(res, 200, { ok: true });
    })
    .get('/api/cli', ({ res }) => sendJson(res, 200, { available: openspecCli() !== null }))
    .get('/api/gates', ({ res }) => sendJson(res, 200, readGateSettings(options.root)))
    .post('/api/gates', async ({ req, res }) => {
      const settings = writeGateSettings(options.root, parseGateSettings(await readJsonBody(req)));
      refresh(['gates']);
      sendJson(res, 200, settings);
    })
    .post('/api/changes/:id/archive', async ({ req, res, params }) => {
      const change = findChange(reader.model.changes, params.id);
      const consent = parseContinueAnyway(await readOptionalJsonBody(req));
      const cli = openspecCli();
      if (!cli) {
        throw new HttpError(
          503,
          `The OpenSpec CLI was not found. Run: openspec archive ${change.id}`,
        );
      }
      if (cliRunning) throw new HttpError(409, 'An OpenSpec action is already running');
      // The skip record is written inside the change folder, so the archive moves it too.
      passGate(options.root, change, 'archive', consent);
      cliRunning = true;
      try {
        const result = await runArchive(options.root, change.id, cli, options.cliTimeoutMs);
        if (result.ok) refresh([`change:${change.id}`, 'history', 'specs']);
        sendJson(res, 200, result);
      } finally {
        cliRunning = false;
      }
    })
    .post('/api/validate', async ({ res }) => {
      const cli = openspecCli();
      if (!cli) throw new HttpError(503, 'The OpenSpec CLI was not found.');
      if (cliRunning) throw new HttpError(409, 'An OpenSpec action is already running');
      cliRunning = true;
      try {
        sendJson(res, 200, await runValidate(options.root, cli, options.cliTimeoutMs));
      } finally {
        cliRunning = false;
      }
    })
    .get('/api/specs', ({ res }) => sendJson(res, 200, { specs: reader.model.specs }))
    .get('/api/history', ({ res }) =>
      sendJson(res, 200, { changes: reader.model.archived.map(listItem) }),
    )
    .get('/api/history/:id', ({ res, params }) =>
      sendJson(res, 200, withGroups(findChange(reader.model.archived, params.id))),
    )
    .get('/api/history/:id/reviews', ({ res, params }) =>
      sendJson(res, 200, readReviews(options.root, findChange(reader.model.archived, params.id))),
    )
    .get('/api/history/:id/log', ({ res, params }) =>
      sendJson(res, 200, readChangeLog(options.root, findChange(reader.model.archived, params.id))),
    )
    .post('/api/history/:id/reviews/*', ({ params }) => {
      findChange(reader.model.archived, params.id);
      throw new HttpError(409, 'Archived changes are read-only');
    })
    .get('/api/documents', ({ res, url }) => {
      const path = url.searchParams.get('path');
      if (path === null) throw new HttpError(400, 'Missing "path" query parameter');
      sendJson(res, 200, readDocument(options.root, path));
    })
    .get(
      '/api/events',
      eventsHandler(
        (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        options.keepAliveMs,
        (listener) => {
          sessionListeners.add(listener);
          return () => sessionListeners.delete(listener);
        },
      ),
    )
    .get('/api/*', () => {
      throw new HttpError(404, 'Not found');
    })
    .get('/*', (context) => serveStatic(options.webDir, token, context));

  const server = createServer((req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    if (!isAllowedHost(req, ownPort)) {
      sendJson(res, 403, { error: 'Forbidden: unexpected Host header' });
      return;
    }
    if (!isAllowedRequest(req, token, ownOrigin)) {
      sendJson(res, 403, { error: 'Forbidden: request did not come from the dashboard page' });
      return;
    }
    if (SETUP_BLOCKED.test(req.url ?? '') && !projectReady()) {
      sendJson(res, 409, { error: 'This folder is not an OpenSpec project yet', setup: true });
      return;
    }
    void router.handle(req, res);
  });

  return {
    server,
    token,
    model: () => reader.model,
    refresh: (scopes = ['*']) => refresh(scopes),
    onInvalidate: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    listen: (port) =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, HOST, () => {
          server.off('error', reject);
          const { port: actual } = server.address() as AddressInfo;
          ownPort = actual;
          ownOrigin = `http://${HOST}:${actual}`;
          // The sessions that worked on them ended with the last server.
          pauseInterrupted(options.root);
          if (!options.watch) {
            resolve(actual);
            return;
          }
          watchWanted = options.watch === true ? {} : options.watch;
          void activate(false).then(() => resolve(actual));
        });
      }),
    startLogs: (onError) => {
      if (!logs) {
        logs = new LogService({ root: options.root, git: findGitProject(options.root), onError });
        logsStarted = logs.start(reader.model.changes);
      }
      return logsStarted!;
    },
    close: async () => {
      models.killAll();
      process.off('exit', killModelLists);
      await lanes.stopAll();
      process.off('exit', killSessions);
      sessionListeners.clear();
      await watcher?.close();
      await logs?.idle();
      listeners.clear();
      await new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      });
    },
  };
}

/** Serves the built web app. Paths that leave `webDir` are not served. */
function serveStatic(webDir: string, token: string, { res, params }: RouteContext): void {
  const requested = params['*'] || 'index.html';
  let realBase: string;
  try {
    realBase = realpathSync(webDir);
  } catch {
    throw new HttpError(503, 'The web app is not built. Run "npm run build".');
  }
  let real: string;
  try {
    real = realpathSync(join(webDir, requested));
  } catch {
    // A page address such as /changes/<id> is a route of the app, not a file: give the app's
    // page so the client router can show it. Paths with an extension stay 404.
    if (extname(requested) !== '') throw new HttpError(404, 'Not found');
    real = realpathSync(join(webDir, 'index.html'));
  }
  if (!real.startsWith(realBase + sep) || !statSync(real).isFile()) {
    throw new HttpError(404, 'Not found');
  }
  const isPage = extname(real) === '.html';
  const body = isPage
    ? Buffer.from(injectToken(readFileSync(real, 'utf8'), token))
    : readFileSync(real);
  res.writeHead(200, {
    'Content-Type': CONTENT_TYPES[extname(real)] ?? 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': isPage ? 'no-store' : 'public, max-age=3600',
  });
  res.end(body);
}
