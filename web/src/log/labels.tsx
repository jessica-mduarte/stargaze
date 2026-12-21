import type { LogEntry } from '../api/types';
import { LOG_LABELS, StateMark, type LogLabel } from '../theme/states';

/*
 * The labels of one implementation log entry, drawn the same way on the change log and the
 * Logs page: outline badges from the state registry.
 */

/** The labels an entry carries; `reopened` is known only on the change log's timeline. */
export function entryLabels(entry: LogEntry, reopened = false): LogLabel[] {
  const labels: LogLabel[] = [];
  if (entry.type === 'reconciled') labels.push('reconciled');
  if (reopened) labels.push('reopened');
  if (entry.sharedWith) labels.push('shared');
  if (entry.noStats) labels.push(entry.noStats);
  return labels;
}

export function LogLabels({ entry, reopened = false }: { entry: LogEntry; reopened?: boolean }) {
  const labels = entryLabels(entry, reopened);
  if (labels.length === 0) return null;
  return (
    <ul class="flex flex-wrap gap-2" aria-label="Labels">
      {labels.map((label) => (
        <li key={label}>
          <StateMark
            look={LOG_LABELS[label]}
            label={
              label === 'shared'
                ? `Checked in the same save as ${entry.sharedWith}; its statistics cover both`
                : undefined
            }
          />
        </li>
      ))}
    </ul>
  );
}
