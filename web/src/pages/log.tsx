import { Breadcrumbs } from '../components/breadcrumbs';
import { useApi } from '../api/hooks';
import type { Change, ChangeLogResponse, LogEntry, LogFile } from '../api/types';
import { WarningList } from '../components/progress';
import {
  buildTimeline,
  formatTime,
  formatTotals,
  sumTotals,
  type TaskGroup,
  type TimelineItem,
} from '../log/timeline';

/*
 * A change's implementation log: one block per task, its completions in time order, with
 * the files and lines changed for each. Archived changes show theirs read-only.
 */

export interface ChangeLogPageProps {
  id: string;
  archived?: boolean;
}

export function ChangeLogPage({ id, archived = false }: ChangeLogPageProps) {
  const base = `${archived ? '/history' : '/changes'}/${encodeURIComponent(id)}`;
  const change = useApi<Change>(`/api${base}`);
  const log = useApi<ChangeLogResponse>(`/api${base}/log`);
  const failed = change.error ?? log.error;
  if (!change.data || !log.data) {
    if (!failed) return <p class="text-text-muted">Loading…</p>;
    return (
      <div class="flex flex-col gap-2">
        <h1 class="text-2xl font-semibold">{id}</h1>
        <p class="text-warning">Could not load this log: {failed}</p>
      </div>
    );
  }
  const groups = buildTimeline(log.data.entries, change.data.tasks);
  const completions = log.data.entries.filter((entry) => entry.type !== 'note');

  return (
    <div class="flex flex-col gap-6">
      <header class="flex flex-col gap-2">
        <Breadcrumbs
          items={[
            archived ? { label: 'History', href: '/history' } : { label: 'Changes', href: '/' },
            { label: change.data.name, href: base, mono: true },
            { label: 'Implementation log' },
          ]}
        />
        <h1 class="text-2xl font-semibold">Implementation log: {change.data.name}</h1>
        {archived && <p class="text-sm text-text-muted">Archived change (read-only)</p>}
        {completions.length > 0 && (
          <p class="text-sm text-text-muted" data-totals>
            {completions.length} {completions.length === 1 ? 'completion' : 'completions'} ·{' '}
            {formatTotals(sumTotals(completions))}
          </p>
        )}
        <WarningList warnings={log.data.warnings} />
      </header>
      {groups.length === 0 ? (
        <p class="text-text-muted">
          No entries yet. A task is logged when it is checked off while the dashboard is running.
        </p>
      ) : (
        <ol class="flex flex-col gap-4">
          {groups.map((group) => (
            <TaskBlock key={group.key} group={group} />
          ))}
        </ol>
      )}
    </div>
  );
}

function TaskBlock({ group }: { group: TaskGroup }) {
  const entries = group.items.map((item) => item.entry);
  return (
    <li class="flex flex-col gap-2 rounded-md border border-border p-3" data-task={group.key}>
      <h2 class="font-semibold">
        {group.taskId && <span class="font-mono text-text-muted">{group.taskId} </span>}
        {group.taskText}
      </h2>
      <p class="text-sm text-text-muted">
        {group.section ?? 'No section'}
        {/* Only when some completion has statistics: a shared or reconciled one has none of its own. */}
        {entries.some((entry) => entry.files) && ` · ${formatTotals(sumTotals(entries))}`}
        {!group.inTasks && ' · no longer in the tasks file'}
      </p>
      {group.notes.map((note) => (
        <Note key={note.at} note={note} />
      ))}
      <ol class="flex flex-col gap-2">
        {group.items.map((item) => (
          <Completion key={item.entry.at} item={item} />
        ))}
      </ol>
    </li>
  );
}

function Completion({ item }: { item: TimelineItem }) {
  const { entry } = item;
  const labels = [
    entry.type === 'reconciled' && 'Completed while the dashboard was closed',
    item.reopened && 'Reopened',
    entry.sharedWith &&
      `Checked in the same save as ${entry.sharedWith}; its statistics cover both`,
    entry.noStats === 'no-git' && 'Statistics need git',
    entry.noStats === 'git-error' && 'Statistics unavailable: git failed',
  ].filter((label): label is string => Boolean(label));
  return (
    <li class="flex flex-col gap-1 border-l-2 border-border pl-3 text-sm" data-entry={entry.type}>
      <p>
        <span class="text-text-muted">{formatTime(entry.at)}</span>
        {entry.totals && <span> · {formatTotals(entry.totals)}</span>}
      </p>
      {labels.length > 0 && (
        <ul class="flex flex-wrap gap-2" aria-label="Labels">
          {labels.map((label) => (
            <li key={label} class="rounded bg-surface-muted px-2 text-text-muted">
              {label}
            </li>
          ))}
        </ul>
      )}
      {entry.files && entry.files.length > 0 && (
        <ul aria-label="Files" class="font-mono text-xs">
          {entry.files.map((file) => (
            <FileRow key={file.path} file={file} />
          ))}
        </ul>
      )}
      {item.notes.map((note) => (
        <Note key={note.at} note={note} />
      ))}
    </li>
  );
}

const STATUS_LABELS: Record<LogFile['status'], string> = {
  added: 'A',
  modified: 'M',
  deleted: 'D',
  renamed: 'R',
};

function FileRow({ file }: { file: LogFile }) {
  return (
    <li>
      <abbr title={file.status} class="no-underline">
        {STATUS_LABELS[file.status]}
      </abbr>{' '}
      {file.from && `${file.from} → `}
      {file.path}{' '}
      <span class="text-text-muted">
        {file.added === null ? '(binary)' : `+${file.added} −${file.removed}`}
      </span>
    </li>
  );
}

function Note({ note }: { note: LogEntry }) {
  return (
    <p class="text-sm" data-note>
      <span class="text-text-muted">Note ({formatTime(note.at)}):</span> {note.note}
    </p>
  );
}
