import { Link } from 'wouter-preact';
import type { ArtifactStatus, ReviewState } from '../api/types';
import { Icon } from '../theme/icons';
import { badgeClasses, REVIEW_STATES } from '../theme/states';
import { encodePath } from './documents';

/** How each review state is named on the page, from the state registry. */
export const REVIEW_LABELS = Object.fromEntries(
  Object.entries(REVIEW_STATES).map(([state, look]) => [state, look.label]),
) as Record<ReviewState, string>;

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
  const look = REVIEW_STATES[state];
  return href ? (
    <Link href={href} class={badgeClasses(look)} data-review={state} title="Open the review">
      <Icon name={look.icon} size={12} />
      {look.label}
    </Link>
  ) : (
    <span class={badgeClasses(look)} data-review={state}>
      <Icon name={look.icon} size={12} />
      {look.label}
    </span>
  );
}
