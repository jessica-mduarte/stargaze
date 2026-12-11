import type { ArtifactStatus } from './artifacts.js';
import type { SchemaDefinition } from './schema.js';

export type ChangeState = 'planning' | 'ready' | 'in-progress' | 'complete';

/**
 * The artifacts that must be done before implementation: the schema's `apply.requires`
 * (in spec-driven, just `tasks`), else an artifact with id `tasks`, else every artifact.
 */
export function implementationGate(schema: SchemaDefinition): string[] {
  if (schema.apply && schema.apply.requires.length > 0) return schema.apply.requires;
  if (schema.artifacts.some((artifact) => artifact.id === 'tasks')) return ['tasks'];
  return schema.artifacts.map((artifact) => artifact.id);
}

/**
 * Classifies a change:
 * - `planning`: the artifacts needed before implementation are not all done (or skipped)
 * - `ready`: they are, and no task is complete or marked in progress
 * - `in-progress`: some tasks are complete or marked in progress (`[~]` / `[-]`)
 * - `complete`: every task is complete, and there is at least one
 *
 * For a change whose schema is unknown (no artifact status), the state comes from the
 * task counts alone: no tasks means `planning`.
 */
export function deriveChangeState(
  schema: SchemaDefinition | null,
  artifacts: ArtifactStatus[],
  tasks: { completed: number; total: number; inProgress?: number },
): ChangeState {
  const planned = schema
    ? implementationGate(schema).every((id) => {
        const status = artifacts.find((artifact) => artifact.id === id)?.status;
        return status === 'done' || status === 'skipped';
      })
    : tasks.total > 0;
  if (!planned) return 'planning';
  if (tasks.total > 0 && tasks.completed === tasks.total) return 'complete';
  if (tasks.completed > 0 || (tasks.inProgress ?? 0) > 0) return 'in-progress';
  return 'ready';
}
