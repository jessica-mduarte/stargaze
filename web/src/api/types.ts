/*
 * Shapes of the JSON the server sends. Written out here because the browser code cannot
 * import the server modules (they use node:fs). test/api-types.test.ts checks at type-check
 * time that these stay compatible with the server's own types. delegation.ts has no imports, so
 * the page shares it.
 */

import type { Delegation, Part } from '../../../src/stargaze/delegation.js';

export interface Warning {
  path: string;
  message: string;
}

export type ChangeState = 'planning' | 'ready' | 'in-progress' | 'complete';
export type ArtifactState = 'done' | 'skipped' | 'ready' | 'blocked';

export interface ArtifactStatus {
  id: string;
  generates: string;
  status: ArtifactState;
  requires: string[];
  missing: string[];
}

export interface Task {
  file: string;
  line: number;
  marker: string;
  done: boolean;
  inProgress: boolean;
  id: string | null;
  text: string;
  level: number;
  section: string | null;
}

export interface SectionProgress {
  file: string;
  heading: string | null;
  completed: number;
  total: number;
  inProgress: boolean;
  complete: boolean;
}

export interface RequirementSummary {
  name: string;
  line: number;
  scenarios: { name: string; line: number }[];
}

export interface DeltaSpec {
  id: string;
  path: string;
  added: RequirementSummary[];
  modified: RequirementSummary[];
  removed: string[];
  renamed: { from: string; to: string }[];
}

export interface Progress {
  completed: number;
  total: number;
  inProgress: number;
}

/** A change as `/api/changes/:id` and `/api/history/:id` send it. */
export interface Change {
  id: string;
  name: string;
  archived: boolean;
  archivedOn: string | null;
  path: string;
  lastModified: string;
  schema: {
    name: string;
    from: 'change' | 'config' | 'default';
    source: 'project' | 'user' | 'builtin' | null;
  };
  artifacts: ArtifactStatus[];
  state: ChangeState;
  progress: Progress;
  tasks: Task[];
  sections: SectionProgress[];
  currentTask: Task | null;
  deltas: DeltaSpec[];
  /** Document files in the change folder, relative to it. */
  files: string[];
  warnings: Warning[];
}

/** A change in a list: no task list, deltas or files, plus the name of its current section. */
export type ChangeListItem = Omit<Change, 'tasks' | 'deltas' | 'files'> & {
  currentSection: string | null;
};

export interface ProjectSummary {
  activeByState: Record<ChangeState, number>;
  tasks: { completed: number; total: number };
  specs: number;
  requirements: number;
  archived: number;
}

/** Where an active change is in the lifecycle, derived from its files and review state. */
export type Phase = 'planning' | 'in-review' | 'approved' | 'applying' | 'ready-to-archive';

export type GateId = 'implement' | 'archive';

export interface GateResult {
  open: boolean;
  /** What the gate is missing, one short sentence each. */
  missing: string[];
}

/** Review facts, phase and gates of an active change. Mirrors `ChangeStatus` on the server. */
export interface ChangeStatus {
  /** The review state of the whole change. */
  review: ReviewState;
  /** Id of the newest open review request an agent made (any scope), for notifications. */
  reviewRequest: string | null;
  phase: Phase;
  gates: Record<GateId, GateResult>;
  /** True when the change has at least one recorded gate skip. */
  gateSkipped: boolean;
}

/** `GET /api/gates`: whether each gate is enabled for the project. */
export interface GateSettingsResponse {
  implement: boolean;
  archive: boolean;
  /** Set when `gates.yaml` could not be read as settings; both gates are then enabled. */
  warning?: string;
}

/** The body of a gated action the user chose to continue anyway. */
export interface ContinueAnyway {
  continueAnyway?: { reason?: string };
}

/** A 409 from a gated action: which gate refused and what it is missing. */
export interface GateRefusal {
  error: string;
  gate: GateId;
  missing: string[];
}

/** An active change in the home list, with its review facts, phase and gates. */
export type ActiveChangeListItem = ChangeListItem &
  ChangeStatus & {
    /** Ids of the groups the change belongs to. */
    groups: string[];
    /** How many requirements the change's spec deltas touch, and in how many specs. */
    impact: SpecImpact;
  };

export interface SpecImpact {
  specs: number;
  added: number;
  modified: number;
  removed: number;
  renamed: number;
}

/** A change as `/api/changes/:id` and `/api/history/:id` send it, with its group ids and spec impact. */
export type ChangeResponse = Change & { groups: string[]; impact: SpecImpact };

/** An active change as `/api/changes/:id` sends it: plus its review facts, phase and gates. */
export type ActiveChangeResponse = ChangeResponse & ChangeStatus;

export interface ProjectResponse {
  name: string;
  store: string | null;
  /** Whether `config.yaml` has a project context; false offers the onboarding. */
  steering: boolean;
  summary: ProjectSummary;
  changes: ActiveChangeListItem[];
  warnings: Warning[];
}

export interface Spec {
  id: string;
  path: string;
  purpose: string;
  requirementCount: number;
  requirements: RequirementSummary[];
  warnings: Warning[];
  changes: string[];
}

export interface SpecsResponse {
  specs: Spec[];
}

export interface HistoryResponse {
  changes: ChangeListItem[];
}

export interface DocumentResponse {
  path: string;
  content: string;
  modified: string;
}

/**
 * What a file change affects. `reviews:<id>`, `log:<id>` and `gates:<id>` are a change's review
 * state, log and gate skips only; `gates` is the project's gate settings.
 */
export type Scope =
  | '*'
  | 'specs'
  | 'history'
  | 'groups'
  | 'gates'
  | 'priorities'
  | 'lanes'
  | 'models'
  | 'requests'
  | 'usage'
  | `change:${string}`
  | `reviews:${string}`
  | `log:${string}`
  | `gates:${string}`;

export interface ChangedEvent {
  type: 'changed';
  scopes: Scope[];
}

export type ReviewStatus = 'pending' | 'approved' | 'changes-requested';
/** `none`: no round covers the scope. `stale`: approved, but a covered file changed since. */
export type ReviewState = 'none' | 'pending' | 'approved' | 'stale' | 'changes-requested';

export interface ReviewScope {
  type: 'change' | 'artifact';
  artifact?: string;
}

export interface ReviewComment {
  /** Relative to the change folder. */
  file: string;
  startLine: number;
  endLine: number;
  quote: string;
  text: string;
}

export interface FileSnapshot {
  path: string;
  sha256: string;
  content: string;
}

export interface ReviewRound {
  id: string;
  scope: ReviewScope;
  status: ReviewStatus;
  requestedBy: 'agent' | 'user';
  requestedAt: string;
  decidedAt?: string;
  message?: string;
  comments: ReviewComment[];
  files: FileSnapshot[];
}

export interface ScopeSummary {
  state: ReviewState;
  roundId: string | null;
  changedFiles: string[];
  /** The files the scope covers now, relative to the change folder. */
  files: string[];
}

/** GET /api/changes/:id/reviews and /api/history/:id/reviews. */
export interface ReviewsResponse {
  rounds: ReviewRound[];
  change: ScopeSummary;
  artifacts: Record<string, ScopeSummary>;
  warnings: Warning[];
}

export type LogEntryType = 'task-complete' | 'reconciled' | 'note';
export type LogSource = 'watcher' | 'startup' | 'agent';
export type FileStatus = 'added' | 'modified' | 'deleted' | 'renamed';

export interface LogFile {
  /** Relative to the project root; the new path for a rename. */
  path: string;
  status: FileStatus;
  from?: string;
  /** Null for binary files. */
  added: number | null;
  removed: number | null;
}

export interface LogTotals {
  files: number;
  added: number;
  removed: number;
}

export interface LogEntry {
  v: 1;
  type: LogEntryType;
  source: LogSource;
  taskId: string | null;
  taskText: string;
  section: string | null;
  at: string;
  files?: LogFile[];
  totals?: LogTotals;
  /** The key of the task checked in the same save that holds the statistics. */
  sharedWith?: string;
  noStats?: 'no-git' | 'git-error';
  note?: string;
}

/** GET /api/changes/:id/log and /api/history/:id/log. */
export interface ChangeLogResponse {
  entries: LogEntry[];
  warnings: Warning[];
}

export interface LogChangeRef {
  id: string;
  name: string;
  archived: boolean;
}

/** GET /api/logs?q=&change= */
export interface LogSearchResponse {
  results: { change: LogChangeRef; entry: LogEntry }[];
  truncated: boolean;
  changes: LogChangeRef[];
  warnings: Warning[];
}

/** The tokens an agent reported; null for a number it did not report. */
export interface TurnUsage {
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
}

export interface UsageTotals {
  turns: number;
  /** Turns whose agent reported its tokens. */
  reported: number;
  /** Null when no turn reported any. */
  usage: TurnUsage | null;
  lastAt: string;
}

export interface SessionUsage extends UsageTotals {
  sessionId: string | null;
}

export interface ChangeUsage extends UsageTotals {
  /** Null for turns that were not about a change. */
  change: LogChangeRef | null;
  sessions: SessionUsage[];
}

/** GET /api/usage?change= (`-` for turns without a change) */
export interface UsageResponse {
  usage: ChangeUsage[];
  changes: LogChangeRef[];
  warnings: Warning[];
}

/** A group member's state: the change's phase, `archived`, or `planned` when it does not exist yet. */
export type MemberState = Phase | 'archived' | 'planned';

export interface GroupMember {
  /** The name as the groups file lists it. */
  name: string;
  state: MemberState;
  /** Id of the change it resolved to (the archive folder name for an archived one), or null when planned. */
  changeId: string | null;
  progress: { completed: number; total: number } | null;
  currentSection: string | null;
  current: boolean;
}

export interface Group {
  id: string;
  title: string;
  description: string | null;
  changes: string[];
  members: GroupMember[];
  /** Members that are ready to archive or archived. */
  done: number;
  tasks: { completed: number; total: number };
  /** Name of the current member, or null when every member is done. */
  current: string | null;
}

export interface GroupsResponse {
  /** False when the project has no groups file. */
  exists: boolean;
  groups: Group[];
  warnings: Warning[];
}

/** What the user asks the agent for from the dashboard (`GET /api/requests`). */
export type RequestKind =
  'propose' | 'explore' | 'revise' | 'implement' | 'verify' | 'archive' | 'other' | 'onboard';

export type RequestState = 'queued' | 'sent' | 'taken' | 'paused' | 'done' | 'cancelled';
export type PauseReason = 'unfinished' | 'stopped' | 'failed' | 'restarted' | 'unclear';

/** What a request reserves while it runs: everything, the project code, or a change folder. */
export type Reservation = 'project' | 'code' | `change:${string}`;

export type WaitingReason =
  /** Every lane is working, on `requests` unless on a typed message or still starting. */
  | { reason: 'no-lane'; requests: number[] }
  | { reason: 'code-running'; request: number }
  /** Both need the folder of `change`, or, when null, one needs the whole project. */
  | { reason: 'scope-conflict'; request: number; change: string | null }
  /** No lane with its model is free; `running` says whether a lane runs it at all. */
  | ({ reason: 'model'; running: boolean; requests: number[] } & ModelChoice)
  /** The lane of a delegated request's next part works, does not run, or is gone. */
  | { reason: 'lane-busy'; lane: string; requests: number[] }
  | { reason: 'lane-stopped'; lane: string }
  | { reason: 'lane-missing'; lane: string }
  /** It belongs to a conversation of that lane, which has ended. */
  | { reason: 'conversation-ended'; lane: string }
  /** Delegated, while a waiting agent serves the queue. */
  | { reason: 'wait-agent' }
  | { reason: 'no-agent' };

/** An agent and one of its models; the agent's default without a model. */
export interface ModelChoice {
  agent: AgentId;
  model?: string;
}

/** `GET /api/models/defaults`: the default model by type of work; absent for any free lane. */
export interface ModelDefaultsResponse {
  planning?: ModelChoice;
  coding?: ModelChoice;
  /** Why the file could not be used; no default applies then. */
  problem?: string;
}

export interface AgentRequest {
  id: number;
  kind: RequestKind;
  /** The change it is about; null for a new change or a general question. */
  change: string | null;
  text: string;
  options: { section?: string; delegate?: Delegation };
  state: RequestState;
  /** Place in the queue, lowest first. */
  order: number;
  scope: Reservation[];
  /** The model it must run on; absent for any free lane. */
  model?: ModelChoice;
  /** What the agent called that model when the request was sent, with its version. */
  modelName?: string;
  /** The lane it was sent to. */
  lane?: string;
  createdAt: string;
  sentAt?: string;
  takenAt?: string;
  finishedAt?: string;
  /** In `GET /api/requests`, why a queued request cannot start yet; absent when it can. */
  waiting?: WaitingReason;
  /** The part of a delegated request its lane works on, or that it paused at. */
  part?: Part;
  pause?: PauseReason;
  /** The agent's last message of the turn that paused it. */
  pauseMessage?: string;
  /** The plan files' hashes when it paused. */
  planAtPause?: Record<string, string>;
  /** The discussion about a paused request; the lane is filled in when one gets it. */
  discussion?: { request: number; lane?: string; session?: string };
  /** The only conversation it can be sent to. */
  bound?: { lane: string; session: string };
  /** In `GET /api/requests`: what a paused request that is not delegated still has open. */
  left?: string[];
  /** In `GET /api/requests`: the plan changed since it paused. */
  planChanged?: boolean;
  /** In `GET /api/requests`, where an unfinished delegated request stands. */
  delegated?: {
    completed: number;
    total: number;
    /** The current or next part; `model` is its lane's model as the agent names it. */
    part?: { lane: string; sections: string[]; tasks: string[]; model?: string };
    /** What a paused part still has open. */
    left?: string[];
  };
}

/** The answer to `POST /api/requests`. */
export interface CreatedRequest extends AgentRequest {
  /** For a planning request, what its change still waits for. */
  warnings?: string[];
}

/** `GET /api/priorities`: the active changes in work order, and what each depends on. */
export interface WorkOrderResponse {
  changes: {
    name: string;
    dependsOn: { name: string; state: 'archived' | 'active' | 'unknown' }[];
  }[];
  /** Every active and archived change name. */
  names: string[];
  /** Sent back with a save. */
  version: string;
  /** Why the file could not be used. */
  problem?: string;
}

export interface RequestsResponse {
  requests: AgentRequest[];
}

/** `GET /api/agent`: whether a Claude Code session receives the requests. */
export interface AgentStatus {
  connected: boolean;
  connectedAt: string | null;
  /** A `stargaze request wait` process is serving the queue. */
  waiting: boolean;
}

/** `GET /api/cli`: whether the dashboard can run the OpenSpec CLI. */
export interface CliResponse {
  available: boolean;
}

/** `POST /api/changes/:id/archive`. */
export type ArchiveResult =
  | { ok: true; archivedAs: string; warnings: string[]; output: string }
  | { ok: false; error: string; output: string };

/* A lane's session (`/api/session/:lane` and `session` events). Mirrors src/stargaze/session.ts. */

export type SessionState = 'none' | 'starting' | 'ready' | 'busy' | 'waiting' | 'stopped' | 'ended';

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

export type SessionEntry = EntryBase &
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
        /** Absent when the agent reported no token use for this turn. */
        usage?: TurnUsage;
        requestId?: number;
      }
    | { kind: 'notice'; text: string }
  );

/** The coding agents the dashboard session can run. */
export type AgentId = 'claude' | 'cursor' | 'opencode' | 'codex';

/** `GET /api/agents`: each supported agent and whether its program was found. */
export interface AgentsResponse {
  agents: { id: AgentId; name: string; installed: boolean }[];
}

/** `POST /api/models`: each installed agent's models, null when it gave none. */
export interface ModelsResponse {
  models: Partial<Record<AgentId, { id: string; name: string }[] | null>>;
}

export interface SessionSnapshot {
  state: SessionState;
  agent: AgentId | null;
  /** The model chosen for it; null for the agent's default. */
  model: string | null;
  sessionId: string | null;
  agentVersion: string | null;
  permissionMode: string | null;
  startedAt: string | null;
  cost: number | null;
  usage: TurnUsage | null;
  reason: string | null;
  waiting: number;
  entries: SessionEntry[];
}

export type SessionChange =
  | { type: 'entry'; entry: SessionEntry }
  | { type: 'update'; entry: SessionEntry }
  | { type: 'state'; snapshot: Omit<SessionSnapshot, 'entries'> };

/** `GET /api/lanes`: the lanes, each with its session's state. */
export interface LanesResponse {
  /** Whether the project has a lanes file; without one, the browser remembers the agent. */
  defined: boolean;
  lanes: {
    id: string;
    agent: AgentId | null;
    /** Absent for the agent's default. */
    model?: string;
    session: Omit<SessionSnapshot, 'entries'>;
  }[];
  /** Why the lanes file could not be used. */
  problem?: string;
}

export interface SessionStreamEvent {
  type: 'session';
  lane: string;
  event: SessionChange;
}

/** `GET /api/setup`: whether the folder still needs OpenSpec set up. */
export interface SetupResponse {
  setup: boolean;
  /** The folder the dashboard serves. */
  folder: string;
  /** Whether the `openspec` CLI was found. */
  cli: boolean;
}

/** `POST /api/setup/init`. */
export type InitResult =
  { ok: true; output: string } | { ok: false; error: string; output: string };

/** A project health problem (add-practice-guidance), as `/api/project-health` sends it. */
export interface HealthProblem {
  id: string;
  check: 'steering' | 'long-context' | 'spec-purpose' | 'no-tasks' | 'stale' | 'overlap';
  message: string;
  why: string;
  fix:
    | {
        type: 'request';
        label: string;
        request: { kind: 'other' | 'revise' | 'explore'; change: string | null; text: string };
      }
    | { type: 'link'; label: string; href: string };
}

export interface ProjectHealthResponse {
  problems: HealthProblem[];
}

/** `POST /api/validate` (add-practice-guidance D2). */
export interface ValidationIssue {
  level: string;
  path: string;
  message: string;
}

export interface FailedItem {
  id: string;
  type: 'change' | 'spec';
  issues: ValidationIssue[];
}

export type ValidateResult =
  | { ok: true; checked: number; failed: FailedItem[] }
  | { ok: false; error: string; output: string };
