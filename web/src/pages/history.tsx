import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import type { ChangeListItem, HistoryResponse } from '../api/types';
import { ProgressBar, WarningList } from '../components/progress';
import { MEMBER_STATES } from '../theme/states';

/** Archived changes, newest archive date first (the order the server sends). */
export function HistoryPage() {
  const history = useApi<HistoryResponse>('/api/history');
  const [text, setText] = useState('');
  if (!history.data) {
    return history.error ? (
      <p class="text-error">Could not load the history: {history.error}</p>
    ) : (
      <p class="text-text-muted">Loading…</p>
    );
  }
  const changes = history.data.changes;
  const query = text.trim().toLowerCase();
  const shown = changes.filter(
    (change) => query === '' || change.name.toLowerCase().includes(query),
  );

  return (
    <div class="flex flex-col gap-6">
      <div class="flex flex-wrap items-baseline gap-3">
        <h1 class="text-2xl font-semibold">History</h1>
        {changes.length > 0 && (
          <span class="text-text-muted">
            {changes.length} archived {changes.length === 1 ? 'change' : 'changes'}
          </span>
        )}
      </div>
      {changes.length === 0 ? (
        <p class="text-text-muted">
          No archived changes yet. A change is archived with{' '}
          <code class="font-mono">openspec archive &lt;name&gt;</code> once it is done, and then
          shows up here.
        </p>
      ) : (
        <section class="flex flex-col gap-3" aria-label="Archived changes">
          <input
            type="search"
            placeholder="Filter by name"
            aria-label="Filter by name"
            value={text}
            onInput={(event) => setText(event.currentTarget.value)}
            class="self-start rounded-md border border-border bg-surface px-2 py-1 text-sm"
          />
          {shown.length === 0 ? (
            <p class="text-text-muted">No archived changes match this filter.</p>
          ) : (
            <ul class="flex flex-col gap-2">
              {shown.map((change) => (
                <ArchiveRow key={change.id} change={change} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function ArchiveRow({ change }: { change: ChangeListItem }) {
  return (
    <li class="flex flex-col gap-2 rounded-md border border-border p-3" data-change={change.id}>
      <div class="flex flex-wrap items-center gap-3">
        <Link href={`/history/${encodeURIComponent(change.id)}`} class="font-mono font-semibold">
          {change.name}
        </Link>
        <span class="text-sm tabular-nums text-text-muted">
          {change.archivedOn ? (
            <time dateTime={change.archivedOn}>Archived {change.archivedOn}</time>
          ) : (
            'No archive date'
          )}
        </span>
      </div>
      <ProgressBar
        completed={change.progress.completed}
        total={change.progress.total}
        label={`${change.name} tasks`}
        look={MEMBER_STATES.archived}
      />
      <WarningList warnings={change.warnings} />
    </li>
  );
}
