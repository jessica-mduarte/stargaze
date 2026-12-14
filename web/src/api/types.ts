/*
 * Shapes of the JSON the server sends. Written out here because the browser code cannot
 * import the server modules (they use node:fs). test/api-types.test.ts checks at type-check
 * time that these stay compatible with the server's own types.
 */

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

/** An active change in the home list, with its review facts. */
export type ActiveChangeListItem = ChangeListItem & {
  /** The review state of the whole change. */
  review: ReviewState;
  /** Id of the newest open review request an agent made (any scope), for notifications. */
  reviewRequest: string | null;
};

export interface ProjectResponse {
  name: string;
  store: string | null;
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

/** What a file change affects. `reviews:<id>` is a change's review state only. */
export type Scope = '*' | 'specs' | 'history' | `change:${string}` | `reviews:${string}`;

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
