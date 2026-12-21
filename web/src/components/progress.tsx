import type { ArtifactStatus, ChangeState, Warning } from '../api/types';
import { Icon } from '../theme/icons';
import { ARTIFACT_STATES, CHANGE_STATES, StateMark, type StateLook } from '../theme/states';

/*
 * Small building blocks shared by the pages. Colors come only from the theme's semantic
 * names, and states only from the state registry (theme/states.tsx).
 */

/** How each change state is named, from the state registry. */
export const STATE_LABELS = Object.fromEntries(
  Object.entries(CHANGE_STATES).map(([state, look]) => [state, look.label]),
) as Record<ChangeState, string>;

/** Whole percent, rounded down so an unfinished list never shows 100%. */
export function percent(completed: number, total: number): number {
  return total === 0 ? 0 : Math.floor((completed / total) * 100);
}

export function ProgressBar({
  completed,
  total,
  label,
  look,
}: {
  completed: number;
  total: number;
  label: string;
  /** Fill the bar in this state's color; the progress gradient without one. */
  look?: StateLook;
}) {
  const value = percent(completed, total);
  return (
    <div class="flex items-center gap-3">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        class="h-2 flex-1 overflow-hidden rounded-sm bg-surface-muted"
      >
        <div class={`h-full ${look?.bar ?? 'bg-progress'}`} style={{ width: `${value}%` }} />
      </div>
      <span class="w-14 text-right text-sm tabular-nums text-text-muted">
        {total === 0 ? 'No tasks' : `${completed}/${total}`}
      </span>
    </div>
  );
}

export function StateBadge({ state }: { state: ChangeState }) {
  return <StateMark look={CHANGE_STATES[state]} />;
}

export function ArtifactChips({ artifacts }: { artifacts: ArtifactStatus[] }) {
  return (
    <ul class="flex flex-wrap gap-1" aria-label="Artifacts">
      {artifacts.map((artifact) => (
        <li key={artifact.id} title={`${artifact.id}: ${artifact.status}`}>
          <StateMark look={ARTIFACT_STATES[artifact.status]} label={artifact.id} />
          <span class="sr-only">: {artifact.status}</span>
        </li>
      ))}
    </ul>
  );
}

export function WarningList({ warnings }: { warnings: Warning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul class="text-sm text-warning" aria-label="Warnings">
      {warnings.map((warning, index) => (
        <li key={index} class="flex items-start gap-1">
          <Icon name="triangle-alert" size={14} class="mt-0.5" />
          <span>
            <code class="font-mono">{warning.path}</code>: {warning.message}
          </span>
        </li>
      ))}
    </ul>
  );
}
