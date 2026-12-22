import {
  orderChanges,
  readPriorities,
  resolveDependencies,
  writePriorities,
  type Dependency,
  type Priorities,
} from '../core/priorities.js';
import type { ProjectModel } from '../core/project.js';
import type { NewRequest } from '../stargaze/requests.js';
import { HttpError } from './router.js';

/*
 * The work order of the active changes: what the page reads and saves, and the dependency
 * gate. The gate is apart from the plan approval gate (./gates.ts): it cannot be turned off
 * or skipped. To go ahead anyway, the user edits the declared dependencies.
 */

/** What `GET /api/priorities` sends. */
export interface WorkOrder {
  /** The active changes, first to work on first. */
  changes: { name: string; dependsOn: Dependency[] }[];
  /** Every active and archived change name, for choosing a dependency. */
  names: string[];
  /** Sent back with a save, which is refused when the file changed since. */
  version: string;
  /** Why the file could not be used. */
  problem?: string;
}

type Project = Pick<ProjectModel, 'changes' | 'archived'>;

const activeOrder = (project: Project, priorities: Priorities) =>
  orderChanges(
    project.changes.map((change) => change.name),
    priorities.order,
  );

export function workOrder(root: string, project: Project): WorkOrder {
  const priorities = readPriorities(root);
  const all = [...project.changes, ...project.archived].map((change) => change.name);
  return {
    changes: activeOrder(project, priorities).map((name) => ({
      name,
      dependsOn: resolveDependencies(priorities.dependsOn.get(name) ?? [], project),
    })),
    names: [...new Set(all)].sort(),
    version: priorities.version,
    ...(priorities.problem ? { problem: priorities.problem } : {}),
  };
}

/**
 * Saves `{ change, version }` with either `move` ("up" or "down") or `dependsOn` (the whole
 * list). Refused when the file changed since the page read it, and when it cannot be read:
 * writing would then lose what it holds.
 */
export function saveWorkOrder(root: string, project: Project, body: unknown): WorkOrder {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be an object');
  }
  const { change, version, move, dependsOn } = body as Record<string, unknown>;
  if (typeof change !== 'string' || !project.changes.some((active) => active.name === change)) {
    throw new HttpError(404, `No active change named "${String(change)}"`);
  }
  const priorities = readPriorities(root);
  if (priorities.problem) throw new HttpError(409, `${priorities.problem}. Fix the file first.`);
  if (version !== priorities.version) {
    throw new HttpError(
      409,
      'The work order changed since this page read it. Reload and try again.',
    );
  }
  const order = activeOrder(project, priorities);
  if (move === 'up' || move === 'down') {
    const from = order.indexOf(change);
    const to = from + (move === 'up' ? -1 : 1);
    if (to < 0 || to >= order.length) return workOrder(root, project);
    order.splice(to, 0, ...order.splice(from, 1));
    writePriorities(root, { order, dependsOn: priorities.dependsOn });
  } else {
    const next = new Map(priorities.dependsOn);
    next.set(change, parseDependencies(change, dependsOn, next.get(change) ?? [], project));
    // Declaring a dependency does not save an order the user never chose.
    writePriorities(root, { order: priorities.order, dependsOn: next });
  }
  return workOrder(root, project);
}

/** New names must be real changes; one already in the file may stay, even if it is unknown. */
function parseDependencies(
  change: string,
  value: unknown,
  current: readonly string[],
  project: Project,
): string[] {
  if (!Array.isArray(value) || value.some((name) => typeof name !== 'string')) {
    throw new HttpError(
      400,
      'Expected "move" as "up" or "down", or "dependsOn" as a list of names',
    );
  }
  const names = [...new Set(value as string[])];
  if (names.includes(change)) throw new HttpError(400, 'A change cannot depend on itself');
  for (const { name, state } of resolveDependencies(names, project)) {
    if (state === 'unknown' && !current.includes(name)) {
      throw new HttpError(400, `No change is named "${name}"`);
    }
  }
  return names;
}

/** What a change still waits for; empty when nothing holds it back. */
function unmet(root: string, project: Project, change: string): string[] {
  const priorities = readPriorities(root);
  if (priorities.problem) return [`${priorities.problem}, so what it depends on is unknown`];
  return resolveDependencies(priorities.dependsOn.get(change) ?? [], project)
    .filter((dependency) => dependency.state !== 'archived')
    .map(({ name, state }) =>
      state === 'unknown' ? `No change is named ${name}` : `${name} is not archived yet`,
    );
}

/** Throws 409 while a declared dependency of the change is not archived. */
export function passDependencies(root: string, project: Project, change: string): void {
  const missing = unmet(root, project, change);
  if (missing.length > 0) {
    throw new HttpError(409, `Implement waits for what it depends on: ${missing.join('; ')}`, {
      gate: 'dependencies',
      missing,
    });
  }
}

const PLANNING: readonly NewRequest['kind'][] = ['explore', 'revise', 'propose', 'verify'];

/** For a planning request, what its change still waits for: it goes ahead, with a warning. */
export function dependencyWarnings(root: string, project: Project, request: NewRequest): string[] {
  return request.change && PLANNING.includes(request.kind)
    ? unmet(root, project, request.change)
    : [];
}
