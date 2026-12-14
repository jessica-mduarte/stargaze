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
  planning: 'text-state-planning border-state-planning',
  ready: 'text-state-ready border-state-ready',
  'in-progress': 'text-state-in-progress border-state-in-progress',
  complete: 'text-state-complete border-state-complete',
};

export const ARTIFACT_CLASSES: Record<ArtifactState, string> = {
  done: 'text-artifact-done border-artifact-done',
  ready: 'text-artifact-ready border-artifact-ready',
  blocked: 'text-artifact-blocked border-artifact-blocked',
  skipped: 'text-artifact-skipped border-artifact-skipped',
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
