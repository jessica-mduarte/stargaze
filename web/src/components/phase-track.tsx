import type { Phase } from '../api/types';
import { Icon } from '../theme/icons';
import { PHASE_STATES, TRACK_MARKS } from '../theme/states';

/*
 * The phase track on the change page: the five phases as a row of labelled marks, the current
 * one ringed. Marks differ in shape (checked, ringed dot, empty), so it reads without color.
 */

const PHASES = Object.keys(PHASE_STATES) as Phase[];

export function phaseNumber(phase: Phase): number {
  return PHASES.indexOf(phase) + 1;
}

export function phaseTrackLabel(phase: Phase): string {
  return `Phase: ${PHASE_STATES[phase].label}, ${phaseNumber(phase)} of ${PHASES.length}`;
}

type Mark = 'passed' | 'current' | 'later';

function markOf(index: number, current: number): Mark {
  return index < current ? 'passed' : index === current ? 'current' : 'later';
}

function TrackMark({ mark }: { mark: Mark }) {
  return (
    <span
      data-mark={mark}
      class={`inline-flex shrink-0 items-center justify-center rounded-full border size-4.5 ${TRACK_MARKS[mark]}`}
    >
      {mark === 'passed' && <Icon name="check" size={13} />}
      {mark === 'current' && <span class="size-2 rounded-full bg-accent" />}
    </span>
  );
}

export function PhaseTrack({ phase }: { phase: Phase }) {
  const current = PHASES.indexOf(phase);
  const label = phaseTrackLabel(phase);
  return (
    <div role="img" aria-label={label}>
      <ol class="flex items-start">
        {PHASES.map((step, index) => {
          const mark = markOf(index, current);
          return (
            <li
              key={step}
              data-phase={step}
              class="flex min-w-0 flex-1 flex-col items-center gap-1"
            >
              <span class="flex w-full items-center">
                <span
                  class={`h-0.5 flex-1 ${index === 0 ? 'invisible' : index <= current ? TRACK_MARKS.linePassed : TRACK_MARKS.lineLater}`}
                />
                <TrackMark mark={mark} />
                <span
                  class={`h-0.5 flex-1 ${index === PHASES.length - 1 ? 'invisible' : index < current ? TRACK_MARKS.linePassed : TRACK_MARKS.lineLater}`}
                />
              </span>
              <span
                aria-hidden="true"
                class={`text-center text-xs ${mark === 'current' ? 'font-semibold text-text' : 'text-text-muted'}`}
              >
                {PHASE_STATES[step].label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
