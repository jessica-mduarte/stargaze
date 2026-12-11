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
  warnings: Warning[];
}

/** A change in a list: no task list or deltas, plus the name of its current section. */
export type ChangeListItem = Omit<Change, 'tasks' | 'deltas'> & { currentSection: string | null };

export interface ProjectSummary {
  activeByState: Record<ChangeState, number>;
  tasks: { completed: number; total: number };
  specs: number;
  requirements: number;
  archived: number;
}

export interface ProjectResponse {
  name: string;
  store: string | null;
  summary: ProjectSummary;
  changes: ChangeListItem[];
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

export type Scope = '*' | 'specs' | 'history' | `change:${string}`;

export interface ChangedEvent {
  type: 'changed';
  scopes: Scope[];
}
