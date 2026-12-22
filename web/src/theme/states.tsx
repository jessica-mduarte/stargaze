import type {
  ArtifactState,
  MemberState,
  PauseReason,
  Phase,
  ReviewState,
  SessionState,
} from '../api/types';
import type { Operation } from '../markdown/spec-structure';
import { Icon, type IconName } from './icons';

/*
 * The state registry: the one place that decides how each state looks (badge color, icon,
 * label, and the colored ink used for its icon and progress bar). Pages show states only
 * through `StateMark` and `stateLook`, so a state looks the same everywhere.
 * `npm run lint` fails on state colors used anywhere else.
 *
 * Class names are written out in full so Tailwind finds them.
 */

export interface StateLook {
  label: string;
  icon: IconName;
  /** Badge fill, border and text. */
  badge: string;
  /** Text color for the icon shown on its own. */
  ink: string;
  /** Fill for a progress bar. */
  bar: string;
}

const VIOLET = {
  badge: 'bg-badge-violet border-badge-violet text-badge-text font-semibold',
  ink: 'text-ink-violet',
  bar: 'bg-ink-violet',
};
const BLUE = {
  badge: 'bg-badge-blue border-badge-blue text-badge-text font-semibold',
  ink: 'text-ink-blue',
  bar: 'bg-ink-blue',
};
const AMBER = {
  badge: 'bg-badge-amber border-badge-amber text-badge-text font-semibold',
  ink: 'text-ink-amber',
  bar: 'bg-ink-amber',
};
const GREEN = {
  badge: 'bg-badge-green border-badge-green text-badge-text font-semibold',
  ink: 'text-ink-green',
  bar: 'bg-ink-green',
};
const CYAN = {
  badge: 'bg-badge-cyan border-badge-cyan text-badge-text font-semibold',
  ink: 'text-ink-cyan',
  bar: 'bg-ink-cyan',
};
const ORANGE = {
  badge: 'bg-badge-orange border-badge-orange text-badge-text font-semibold',
  ink: 'text-ink-orange',
  bar: 'bg-ink-orange',
};
const RED = {
  badge: 'bg-badge-red border-badge-red text-badge-text font-semibold',
  ink: 'text-ink-red',
  bar: 'bg-ink-red',
};
const GRAY = {
  badge: 'bg-badge-gray border-badge-gray text-badge-text font-semibold',
  ink: 'text-ink-gray',
  bar: 'bg-ink-gray',
};
/** Progress bars of active changes share one gradient fill; the badge still tells the state. */
const PROGRESS = 'bg-progress';
/** No fill: states that are not there yet (planned, not reviewed). */
const OUTLINE = { badge: 'border-text text-text', ink: 'text-text', bar: PROGRESS };
const DASHED = { ...OUTLINE, badge: 'border-text border-dashed text-text' };

/** The phases of an active change, in workflow order (the order of this object). */
export const PHASE_STATES: Record<Phase, StateLook> = {
  planning: { label: 'Planning', icon: 'pencil', ...VIOLET, bar: PROGRESS },
  'in-review': { label: 'In review', icon: 'scan-eye', ...CYAN, bar: PROGRESS },
  approved: { label: 'Approved', icon: 'badge-check', ...BLUE, bar: PROGRESS },
  applying: { label: 'Applying', icon: 'loader-circle', ...AMBER, bar: PROGRESS },
  'ready-to-archive': { label: 'Ready to archive', icon: 'circle-check', ...GREEN, bar: PROGRESS },
};

export const MEMBER_STATES: Record<MemberState, StateLook> = {
  ...PHASE_STATES,
  archived: { label: 'Archived', icon: 'archive', ...GRAY },
  planned: { label: 'Planned', icon: 'circle-dashed', ...DASHED },
};

export const ARTIFACT_STATES: Record<ArtifactState, StateLook> = {
  done: { label: 'Done', icon: 'circle-check', ...GREEN },
  ready: { label: 'Ready', icon: 'circle-dot', ...BLUE },
  blocked: { label: 'Blocked', icon: 'lock', ...RED },
  skipped: { label: 'Skipped', icon: 'circle-slash', ...GRAY },
};

export const DELTA_STATES: Record<Operation, StateLook> = {
  added: { label: 'Added', icon: 'plus', ...GREEN },
  modified: { label: 'Modified', icon: 'pencil', ...AMBER },
  removed: { label: 'Removed', icon: 'minus', ...RED },
  renamed: { label: 'Renamed', icon: 'arrow-right-left', ...BLUE },
};

export const REVIEW_STATES: Record<ReviewState, StateLook> = {
  none: { label: 'Not reviewed', icon: 'circle', ...OUTLINE },
  pending: { label: 'Awaiting review', icon: 'scan-eye', ...CYAN },
  approved: { label: 'Approved', icon: 'check', ...GREEN },
  stale: { label: 'Changed since approval', icon: 'clock', ...ORANGE },
  'changes-requested': {
    label: 'Changes requested',
    icon: 'message-square-warning',
    ...RED,
  },
};

const REVISION: StateLook = { label: 'Needs revision', icon: 'message-circle', ...ORANGE };
const PROBLEM: StateLook = { label: 'Problem found', icon: 'triangle-alert', ...RED };

/**
 * A paused request: something is wrong and must be fixed, or work is left for the user to look at
 * (decided 2026-12-22). They differ in icon and words as well as color.
 */
export const PAUSE_STATES: Record<PauseReason, StateLook> = {
  unfinished: REVISION,
  stopped: REVISION,
  restarted: REVISION,
  failed: PROBLEM,
  unclear: PROBLEM,
};

/** A task section with every task done, on the change page. */
export const SECTION_COMPLETE: StateLook = { label: 'Complete', icon: 'circle-check', ...GREEN };

/** The mark on a change whose gate was skipped with Continue anyway: an outline badge. */
export const GATE_SKIPPED: StateLook = {
  label: 'Gate skipped',
  icon: 'triangle-alert',
  ...OUTLINE,
};

/**
 * The marks of the phase track. Passed phases are filled and checked, the current one has an
 * accent ring around a dot, and later ones are empty outlines, so they differ in shape as
 * well as color.
 */
export const TRACK_MARKS = {
  passed: 'bg-done border-done text-surface',
  current: 'border-accent ring-2 ring-accent/40 bg-surface text-accent',
  later: 'border-text-muted bg-surface',
  /** The line between two marks: solid up to the current phase. */
  linePassed: 'bg-done',
  lineLater: 'bg-border-subtle',
} as const;

/** Labels on implementation log entries: outline badges, no fill (decided 2026-12-21). */
export type LogLabel = 'reconciled' | 'reopened' | 'shared' | 'no-git' | 'git-error';

export const LOG_LABELS: Record<LogLabel, StateLook> = {
  reconciled: { label: 'Completed while the dashboard was closed', icon: 'clock', ...OUTLINE },
  reopened: { label: 'Reopened', icon: 'rotate-ccw', ...OUTLINE },
  shared: { label: 'Checked in the same save', icon: 'link', ...OUTLINE },
  'no-git': { label: 'Statistics need git', icon: 'circle-slash', ...OUTLINE },
  'git-error': { label: 'Statistics unavailable: git failed', icon: 'circle-slash', ...OUTLINE },
};

/**
 * The dot on the header's session button: gray when idle, amber at work, green ready, and the
 * accent with a soft glow while the agent waits for the user.
 */
export const SESSION_DOTS: Record<SessionState, string> = {
  none: GRAY.bar,
  stopped: GRAY.bar,
  ended: GRAY.bar,
  starting: AMBER.bar,
  busy: AMBER.bar,
  waiting: 'bg-accent ring-3 ring-accent/25',
  ready: GREEN.bar,
};

const BADGE = 'inline-flex items-center gap-1 rounded-sm border px-1.5 text-xs';

/** A badge: the state's icon and label on its color. */
export function StateMark({
  look,
  label,
  class: className,
}: {
  look: StateLook;
  /** Shown instead of the state's own label (artifact chips show the artifact id). */
  label?: string;
  class?: string;
}) {
  return (
    <span class={`${BADGE} ${look.badge} ${className ?? ''}`}>
      <Icon name={look.icon} size={12} />
      {label ?? look.label}
    </span>
  );
}

/** Classes for a link styled as a badge (the review badge links to the review). */
export function badgeClasses(look: StateLook): string {
  return `${BADGE} ${look.badge}`;
}
