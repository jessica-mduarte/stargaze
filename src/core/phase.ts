import type { ChangeState } from './state.js';

/*
 * The phase of an active change: where it is in the OpenSpec lifecycle. Derived each time
 * from the change state (artifacts and tasks) and the review state of the whole change;
 * never stored.
 */

export type Phase = 'planning' | 'in-review' | 'approved' | 'applying' | 'ready-to-archive';

/** The phases in workflow order. */
export const PHASES: readonly Phase[] = [
  'planning',
  'in-review',
  'approved',
  'applying',
  'ready-to-archive',
];

/**
 * The review state of the whole change, as the reviews store reports it. Mirrors
 * `ReviewState` in `src/stargaze/reviews.ts`, which the core does not import.
 */
export type ChangeReviewState = 'none' | 'pending' | 'approved' | 'stale' | 'changes-requested';

export interface TaskCounts {
  completed: number;
  total: number;
  inProgress?: number;
}

/** Whether any task is done or marked in progress. */
export function workStarted(tasks: TaskCounts): boolean {
  return tasks.completed > 0 || (tasks.inProgress ?? 0) > 0;
}

/**
 * The first rule that matches decides:
 * 1. Planning: not planned, or changes were requested and no work started.
 * 2. Ready to archive: at least one task, and all are done.
 * 3. Applying: any task done or in progress, whatever the review state.
 * 4. Approved: the whole change is approved.
 * 5. In review: otherwise.
 */
export function derivePhase(
  state: ChangeState,
  tasks: TaskCounts,
  review: ChangeReviewState,
): Phase {
  if (state === 'planning') return 'planning';
  if (review === 'changes-requested' && !workStarted(tasks)) return 'planning';
  if (tasks.total > 0 && tasks.completed === tasks.total) return 'ready-to-archive';
  if (workStarted(tasks)) return 'applying';
  if (review === 'approved') return 'approved';
  return 'in-review';
}
