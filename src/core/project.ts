import { readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { computeArtifactStatus, type ArtifactStatus } from './artifacts.js';
import { resolveChangeSchema } from './change-schema.js';
import { discoverChanges, type ChangeLocation } from './changes.js';
import { loadProjectConfig } from './config.js';
import { listChangeFiles } from './files.js';
import type { SchemaSource } from './schema.js';
import { sectionProgress, type SectionProgress } from './sections.js';
import { readDeltaSpecs, readMainSpecs, type DeltaSpec, type MainSpec } from './specs.js';
import { deriveChangeState, type ChangeState } from './state.js';
import { readChangeTasks, type Task } from './tasks.js';
import type { ReaderWarning } from './warnings.js';

/*
 * The project model: everything the dashboard shows, built only by reading files.
 * Nothing in this module (or the readers it calls) creates, changes or deletes a file.
 */

export interface ChangeModel {
  id: string;
  name: string;
  archived: boolean;
  archivedOn: string | null;
  /** Folder relative to the project root, with `/` separators. */
  path: string;
  /** Newest modification time of any file in the change (ISO 8601), as OpenSpec sorts by. */
  lastModified: string;
  schema: { name: string; from: 'change' | 'config' | 'default'; source: SchemaSource | null };
  /** Empty when the schema is unknown. */
  artifacts: ArtifactStatus[];
  state: ChangeState;
  progress: { completed: number; total: number; inProgress: number };
  tasks: Task[];
  sections: SectionProgress[];
  /** The first task marked in progress, else the first unchecked task, else null. */
  currentTask: Task | null;
  deltas: DeltaSpec[];
  /** Document files in the change folder, relative to it (see listChangeFiles). */
  files: string[];
  warnings: ReaderWarning[];
}

export interface SpecModel extends MainSpec {
  /** Ids of the active changes whose delta specs touch this spec. */
  changes: string[];
}

export interface ProjectSummary {
  activeByState: Record<ChangeState, number>;
  /** Task completion across all active changes. */
  tasks: { completed: number; total: number };
  specs: number;
  requirements: number;
  archived: number;
}

export interface ProjectModel {
  /** Name of the project folder. */
  name: string;
  root: string;
  /** Set when `config.yaml` declares a `store`, which this version does not read. */
  store: string | null;
  /** The project context from `config.yaml`, trimmed; empty when the steering is missing. */
  context: string;
  summary: ProjectSummary;
  /** Active changes, most recently modified first. */
  changes: ChangeModel[];
  /** Archived changes, newest archive date first. */
  archived: ChangeModel[];
  specs: SpecModel[];
  /** Warnings that are not about a single change or spec (config, discovery). */
  warnings: ReaderWarning[];
}

export interface ReadOptions {
  /** User schema folder; defaults to the platform location OpenSpec uses. */
  userDir?: string;
}

/** Reads one change. Used on its own to refresh a single change when its files change. */
export function readChange(
  change: ChangeLocation,
  root: string,
  configSchema: string | undefined,
  options: ReadOptions = {},
): ChangeModel {
  const resolved = resolveChangeSchema(change, root, configSchema, options);
  const warnings = [...resolved.warnings];

  let artifacts: ArtifactStatus[] = [];
  if (resolved.schema) {
    const status = computeArtifactStatus(
      resolved.schema,
      change.dir,
      change.path,
      resolved.metadata.skipSpecs ?? false,
    );
    artifacts = status.artifacts;
    warnings.push(...status.warnings);
  }

  const tasks = readChangeTasks(resolved.schema, change.dir, change.path);
  warnings.push(...tasks.warnings);
  const deltas = readDeltaSpecs(change.dir, change.path);
  warnings.push(...deltas.warnings);

  return {
    id: change.id,
    name: change.name,
    archived: change.archived,
    archivedOn: change.archivedOn,
    path: change.path,
    lastModified: lastModified(change.dir).toISOString(),
    schema: { name: resolved.name, from: resolved.from, source: resolved.source },
    artifacts,
    state: deriveChangeState(resolved.schema, artifacts, tasks),
    progress: { completed: tasks.completed, total: tasks.total, inProgress: tasks.inProgress },
    tasks: tasks.tasks,
    sections: sectionProgress(tasks.tasks),
    currentTask:
      tasks.tasks.find((task) => task.inProgress) ?? tasks.tasks.find((task) => !task.done) ?? null,
    deltas: deltas.deltas,
    files: listChangeFiles(change.dir),
    warnings,
  };
}

/** What needs re-reading: everything, the main specs, the archive, or one active change. */
/**
 * What a file change affects. `reviews:<id>`, `log:<id>` and `gates:<id>` are a change's
 * review state, implementation log and gate skips only, `groups` is the groups file,
 * `gates` the gate settings, `priorities` the work order, `lanes` the agent lanes, `models` the
 * default models and `usage` the recorded token use: the reader keeps none of them.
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

/**
 * Keeps the project model in memory and re-reads only what a file change affects.
 * Like the rest of the reader, it never writes to the project.
 */
export class ProjectReader {
  private configSchema: string | undefined;
  private store: string | null = null;
  private context = '';
  private configWarnings: ReaderWarning[] = [];
  private discoveryWarnings: ReaderWarning[] = [];
  private active = new Map<string, ChangeModel>();
  private archived = new Map<string, ChangeModel>();
  private mainSpecs: MainSpec[] = [];
  private current!: ProjectModel;

  constructor(
    readonly root: string,
    private readonly options: ReadOptions = {},
  ) {
    this.readAll();
  }

  get model(): ProjectModel {
    return this.current;
  }

  /** Re-reads what the scopes name, then rebuilds the summary and lists. */
  refresh(scopes: Iterable<Scope>): void {
    const wanted = new Set(
      [...scopes].filter(
        (scope) =>
          scope !== 'groups' &&
          scope !== 'gates' &&
          scope !== 'priorities' &&
          scope !== 'lanes' &&
          scope !== 'models' &&
          scope !== 'requests' &&
          scope !== 'usage' &&
          !scope.startsWith('reviews:') &&
          !scope.startsWith('log:') &&
          !scope.startsWith('gates:'),
      ),
    );
    if (wanted.size === 0) return;
    if (wanted.has('*')) {
      this.readAll();
      return;
    }
    const discovered = discoverChanges(this.root);
    this.discoveryWarnings = discovered.warnings;
    for (const scope of wanted) {
      if (scope === 'specs') {
        this.mainSpecs = readMainSpecs(this.root);
      } else if (scope === 'history') {
        this.archived = this.readEach(discovered.archived);
      } else if (scope.startsWith('change:')) {
        const id = scope.slice('change:'.length);
        const location = discovered.active.find((change) => change.id === id);
        if (location) this.active.set(id, this.read(location));
        else this.active.delete(id);
      }
    }
    this.assemble();
  }

  private readAll(): void {
    const config = loadProjectConfig(this.root);
    this.configSchema = config.config.schema;
    this.store = config.config.store ?? null;
    this.context = config.config.context ?? '';
    this.configWarnings = config.warnings;
    const discovered = discoverChanges(this.root);
    this.discoveryWarnings = discovered.warnings;
    this.active = this.readEach(discovered.active);
    this.archived = this.readEach(discovered.archived);
    this.mainSpecs = readMainSpecs(this.root);
    this.assemble();
  }

  private read(change: ChangeLocation): ChangeModel {
    return readChange(change, this.root, this.configSchema, this.options);
  }

  private readEach(changes: ChangeLocation[]): Map<string, ChangeModel> {
    return new Map(changes.map((change) => [change.id, this.read(change)]));
  }

  private assemble(): void {
    const changes = [...this.active.values()].sort(
      (a, b) => b.lastModified.localeCompare(a.lastModified) || a.id.localeCompare(b.id),
    );
    const archived = [...this.archived.values()].sort(
      (a, b) => (b.archivedOn ?? '').localeCompare(a.archivedOn ?? '') || a.id.localeCompare(b.id),
    );
    const specs = this.mainSpecs.map((spec) => ({
      ...spec,
      changes: changes
        .filter((change) => change.deltas.some((delta) => delta.id === spec.id))
        .map((change) => change.id),
    }));

    const activeByState: Record<ChangeState, number> = {
      planning: 0,
      ready: 0,
      'in-progress': 0,
      complete: 0,
    };
    for (const change of changes) activeByState[change.state] += 1;

    this.current = {
      name: basename(this.root),
      root: this.root,
      store: this.store,
      context: this.context,
      summary: {
        activeByState,
        tasks: {
          completed: changes.reduce((sum, change) => sum + change.progress.completed, 0),
          total: changes.reduce((sum, change) => sum + change.progress.total, 0),
        },
        specs: specs.length,
        requirements: specs.reduce((sum, spec) => sum + spec.requirementCount, 0),
        archived: archived.length,
      },
      changes,
      archived,
      specs,
      warnings: [...this.configWarnings, ...this.discoveryWarnings],
    };
  }
}

/** Reads the whole project rooted at `root` (the folder that contains `openspec/`). */
export function readProject(root: string, options: ReadOptions = {}): ProjectModel {
  return new ProjectReader(root, options).model;
}

/**
 * Newest modification time of the files in `dir`, walking sub-folders but not
 * following links to folders (as OpenSpec does); the folder's own time when empty.
 */
function lastModified(dir: string): Date {
  let latest: Date | null = null;
  const walk = (current: string) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      const mtime = statSync(path, { throwIfNoEntry: false })?.mtime;
      if (mtime && (latest === null || mtime > latest)) latest = mtime;
    }
  };
  walk(dir);
  return latest ?? statSync(dir, { throwIfNoEntry: false })?.mtime ?? new Date(0);
}
