import { Link } from 'wouter-preact';
import type { ArtifactStatus, ReviewState } from '../api/types';
import { encodePath } from './documents';

/** How each review state is named on the page. */
export const REVIEW_LABELS: Record<ReviewState, string> = {
  none: 'Not reviewed',
  pending: 'Awaiting review',
  approved: 'Approved',
  stale: 'Changed since approval',
  'changes-requested': 'Changes requested',
};

const REVIEW_CLASSES: Record<ReviewState, string> = {
  none: 'border-review-none text-text',
  pending: 'bg-review-pending border-review-pending text-badge-text font-semibold',
  approved: 'bg-review-approved border-review-approved text-badge-text font-semibold',
  stale: 'bg-review-stale border-review-stale text-badge-text font-semibold',
  'changes-requested':
    'bg-review-changes-requested border-review-changes-requested text-badge-text font-semibold',
};

/**
 * Where a change is reviewed: its first finished single-file artifact in the document
 * viewer, which has the review panel; the change page when there is none.
 */
export function reviewHref(change: { id: string; artifacts: ArtifactStatus[] }): string {
  const base = `/changes/${encodeURIComponent(change.id)}`;
  const first = change.artifacts.find(
    (artifact) => artifact.status === 'done' && !/[*?[{]/.test(artifact.generates),
  );
  return first ? `${base}/docs/${encodePath(first.generates)}` : base;
}

export function ReviewBadge({ state, href }: { state: ReviewState; href?: string }) {
  const classes = `rounded-sm border px-2 text-xs ${REVIEW_CLASSES[state]}`;
  return href ? (
    <Link href={href} class={classes} data-review={state} title="Open the review">
      {REVIEW_LABELS[state]}
    </Link>
  ) : (
    <span class={classes} data-review={state}>
      {REVIEW_LABELS[state]}
    </span>
  );
}
