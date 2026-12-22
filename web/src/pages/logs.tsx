import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useLatest } from '../api/hooks';
import type { LogChangeRef, LogSearchResponse } from '../api/types';
import { WarningList } from '../components/progress';
import { formatTime, formatTotals } from '../log/timeline';
import { LogLabels } from '../log/labels';
import { UsageView } from './usage';

/*
 * Two views: every change's implementation log in one list, newest first, searchable by task
 * text, notes and file paths, and filterable by change; and the token use (usage.tsx).
 */

/** Wait after the last keystroke before searching. */
const SEARCH_DELAY_MS = 250;

const VIEWS = ['Implementation logs', 'Usage'] as const;

export function LogsPage() {
  const [view, setView] = useState<(typeof VIEWS)[number]>(VIEWS[0]);
  return (
    <div class="flex flex-col gap-4">
      <h1 class="text-2xl font-semibold">Logs</h1>
      <div role="tablist" aria-label="Logs" class="flex gap-2 text-sm">
        {VIEWS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={view === name}
            onClick={() => setView(name)}
            class={`rounded-md border px-2 py-0.5 ${
              view === name ? 'border-accent bg-accent text-accent-contrast' : 'border-border'
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={view} class="flex flex-col gap-4">
        {view === 'Usage' ? <UsageView /> : <LogSearch />}
      </div>
    </div>
  );
}

/** The change filter both views use; `children` are extra options. */
export function ChangeFilter({
  changes,
  value,
  onChange,
  children,
}: {
  changes: LogChangeRef[] | undefined;
  value: string;
  onChange: (change: string) => void;
  children?: ComponentChildren;
}) {
  return (
    <label class="flex flex-col gap-1 text-sm">
      Change
      <select
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        class="rounded border border-border px-2 py-1"
      >
        <option value="">All changes</option>
        {changes?.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
            {item.archived ? ' (archived)' : ''}
          </option>
        ))}
        {children}
      </select>
    </label>
  );
}

function LogSearch() {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [change, setChange] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const params = new URLSearchParams();
  if (debounced) params.set('q', debounced);
  if (change) params.set('change', change);
  const queryString = params.toString();
  const { data, error } = useLatest<LogSearchResponse>(
    `/api/logs${queryString ? `?${queryString}` : ''}`,
  );

  return (
    <>
      <form class="flex flex-wrap gap-3" role="search" onSubmit={(event) => event.preventDefault()}>
        <label class="flex flex-1 flex-col gap-1 text-sm">
          Search task text, notes and file paths
          <input
            type="search"
            value={query}
            onInput={(event) => setQuery(event.currentTarget.value)}
            class="rounded border border-border px-2 py-1"
          />
        </label>
        <ChangeFilter changes={data?.changes} value={change} onChange={setChange} />
      </form>
      {error && !data && <p class="text-error">Could not search the logs: {error}</p>}
      {data && <Results data={data} query={debounced} />}
    </>
  );
}

function Results({ data, query }: { data: LogSearchResponse; query: string }) {
  const needle = query.toLowerCase();
  if (data.results.length === 0) {
    return (
      <p class="text-text-muted">
        {query || data.changes.length > 0
          ? 'No entries match.'
          : 'No implementation logs yet. A task is logged when it is checked off while the dashboard is running.'}
      </p>
    );
  }
  return (
    <>
      <WarningList warnings={data.warnings} />
      <p class="text-sm text-text-muted" role="status">
        {data.truncated
          ? `Showing the newest ${data.results.length} matches`
          : `${data.results.length} ${data.results.length === 1 ? 'entry' : 'entries'}`}
      </p>
      <ol class="flex flex-col gap-2">
        {data.results.map(({ change, entry }) => {
          const files = needle
            ? (entry.files ?? []).filter((file) =>
                `${file.path} ${file.from ?? ''}`.toLowerCase().includes(needle),
              )
            : [];
          const base = `${change.archived ? '/history' : '/changes'}/${encodeURIComponent(change.id)}`;
          return (
            <li
              key={`${change.id} ${entry.at} ${entry.taskText} ${entry.type}`}
              class="flex flex-col gap-1 rounded-md border border-border p-3 text-sm"
              data-result
            >
              <p>
                <Link href={`${base}/log`} class="font-mono font-semibold">
                  {change.name}
                </Link>
                {change.archived && <span class="text-text-muted"> (archived)</span>}
                {' · '}
                {entry.taskId && <span class="font-mono">{entry.taskId} </span>}
                {entry.taskText}
              </p>
              <p class="text-text-muted">
                {formatTime(entry.at)}
                {entry.type === 'note' && ' · note'}
                {entry.totals && ` · ${formatTotals(entry.totals)}`}
              </p>
              <LogLabels entry={entry} />
              {entry.note && <p>{entry.note}</p>}
              {files.length > 0 && (
                <ul aria-label="Matching files" class="font-mono text-xs">
                  {files.map((file) => (
                    <li key={file.path}>
                      {file.from && `${file.from} → `}
                      {file.path}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
