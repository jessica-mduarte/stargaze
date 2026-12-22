import type { ChangeReviewState, TaskCounts } from './phase.js';

/*
 * The gates on the dashboard's implement and archive actions. Each says whether it is open
 * and, when closed, what is missing, one short sentence per item. Server and page use the
 * same result: the page never derives a gate itself.
 */

export type GateId = 'implement' | 'archive';

export const GATE_IDS: readonly GateId[] = ['implement', 'archive'];

export interface GateResult {
  open: boolean;
  missing: string[];
}

export interface GateInput {
  review: ChangeReviewState;
  progress: TaskCounts;
}

function approvalMissing(review: ChangeReviewState): string | null {
  switch (review) {
    case 'approved':
      return null;
    case 'stale':
      return 'The plan changed since it was approved';
    case 'changes-requested':
      return 'Changes were requested on the plan';
    default:
      return 'The plan is not approved yet';
  }
}

function result(missing: (string | null)[]): GateResult {
  const items = missing.filter((item): item is string => item !== null);
  return { open: items.length === 0, missing: items };
}

/** Open when the whole change is approved. */
export function implementGate(change: GateInput): GateResult {
  return result([approvalMissing(change.review)]);
}

/** Open when the change has tasks, every one is done, and the whole change is approved. */
export function archiveGate(change: GateInput): GateResult {
  const { completed, total } = change.progress;
  const open = total - completed;
  const tasks =
    total === 0
      ? 'The change has no tasks'
      : open > 0
        ? `${open} ${open === 1 ? 'task is' : 'tasks are'} not done`
        : null;
  return result([tasks, approvalMissing(change.review)]);
}

/** Both gates of a change. */
export function changeGates(change: GateInput): Record<GateId, GateResult> {
  return { implement: implementGate(change), archive: archiveGate(change) };
}
