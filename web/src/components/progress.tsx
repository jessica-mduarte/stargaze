import type { ArtifactState, ArtifactStatus, ChangeState, Warning } from '../api/types';

/*
 * Small building blocks shared by the pages. Colors come only from the theme's semantic
 * names; class names are written out in full so Tailwind finds them.
 */

export const STATE_LABELS: Record<ChangeState, string> = {
  planning: 'Planning',
  ready: 'Ready',
  'in-progress': 'In progress',
  complete: 'Complete',
};

const STATE_CLASSES: Record<ChangeState, string> = {
  planning: 'bg-state-planning border-state-planning text-badge-text font-semibold',
  ready: 'bg-state-ready border-state-ready text-badge-text font-semibold',
  'in-progress': 'bg-state-in-progress border-state-in-progress text-badge-text font-semibold',
  complete: 'bg-state-complete border-state-complete text-badge-text font-semibold',
};

export const ARTIFACT_CLASSES: Record<ArtifactState, string> = {
  done: 'bg-artifact-done border-artifact-done text-badge-text font-semibold',
  ready: 'bg-artifact-ready border-artifact-ready text-badge-text font-semibold',
  blocked: 'bg-artifact-blocked border-artifact-blocked text-badge-text font-semibold',
  skipped: 'bg-artifact-skipped border-artifact-skipped text-badge-text font-semibold',
};

/** Whole percent, rounded down so an unfinished list never shows 100%. */
export function percent(completed: number, total: number): number {
  return total === 0 ? 0 : Math.floor((completed / total) * 100);
}

export function ProgressBar({
  completed,
  total,
  label,
}: {
  completed: number;
  total: number;
  label: string;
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
        <div class="h-full bg-accent" style={{ width: `${value}%` }} />
      </div>
      <span class="w-14 text-right text-sm tabular-nums text-text-muted">
        {total === 0 ? 'No tasks' : `${completed}/${total}`}
      </span>
    </div>
  );
}

export function StateBadge({ state }: { state: ChangeState }) {
  return (
    <span class={`rounded-sm border px-2 text-xs ${STATE_CLASSES[state]}`}>
      {STATE_LABELS[state]}
    </span>
  );
}

export function ArtifactChips({ artifacts }: { artifacts: ArtifactStatus[] }) {
  return (
    <ul class="flex flex-wrap gap-1" aria-label="Artifacts">
      {artifacts.map((artifact) => (
        <li
          key={artifact.id}
          title={`${artifact.id}: ${artifact.status}`}
          class={`rounded-sm border px-1.5 text-xs ${ARTIFACT_CLASSES[artifact.status]}`}
        >
          {artifact.id}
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
        <li key={index}>
          ⚠ <code class="font-mono">{warning.path}</code>: {warning.message}
        </li>
      ))}
    </ul>
  );
}
