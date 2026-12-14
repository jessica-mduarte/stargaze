import type { ChangeModel } from '../core/project.js';
import type { ReaderWarning } from '../core/warnings.js';
import { readLog, type LogEntry } from '../stargaze/logs.js';
import { changeDir } from './reviews.js';

/*
 * The log endpoints' logic: a change's log, and a search over the logs of every change.
 * Read-only.
 */

/** GET /api/changes/:id/log and /api/history/:id/log. */
export interface ChangeLog {
  entries: LogEntry[];
  warnings: ReaderWarning[];
}

export interface LogSearchResult {
  change: { id: string; name: string; archived: boolean };
  entry: LogEntry;
}

/** GET /api/logs?q=&change= */
export interface LogSearch {
  /** Matching entries, newest first. */
  results: LogSearchResult[];
  /** True when there were more than MAX_RESULTS matches; only the newest are listed. */
  truncated: boolean;
  /** Every change that has a log, for the change filter. */
  changes: { id: string; name: string; archived: boolean }[];
  warnings: ReaderWarning[];
}

export const MAX_RESULTS = 500;

export function readChangeLog(root: string, change: ChangeModel): ChangeLog {
  return readLog(changeDir(root, change), change.path);
}

/** Whether an entry's task text, note or a file path (old or new) contains the query, ignoring case. */
export function entryMatches(entry: LogEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === '') return true;
  const haystack = [
    entry.taskId ?? '',
    entry.taskText,
    entry.note ?? '',
    ...(entry.files ?? []).flatMap((file) => [file.path, file.from ?? '']),
  ];
  return haystack.some((text) => text.toLowerCase().includes(needle));
}

/** Searches the logs of active and archived changes; `change` limits it to one change id. */
export function searchLogs(
  root: string,
  changes: readonly ChangeModel[],
  query: string,
  change: string | null,
): LogSearch {
  const results: LogSearchResult[] = [];
  const withLogs: LogSearch['changes'] = [];
  const warnings: ReaderWarning[] = [];
  for (const model of changes) {
    const log = readChangeLog(root, model);
    if (log.entries.length === 0 && log.warnings.length === 0) continue;
    const info = { id: model.id, name: model.name, archived: model.archived };
    withLogs.push(info);
    if (change !== null && model.id !== change) continue;
    warnings.push(...log.warnings);
    for (const entry of log.entries) {
      if (entryMatches(entry, query)) results.push({ change: info, entry });
    }
  }
  results.sort(
    (a, b) => b.entry.at.localeCompare(a.entry.at) || a.change.id.localeCompare(b.change.id),
  );
  return {
    results: results.slice(0, MAX_RESULTS),
    truncated: results.length > MAX_RESULTS,
    changes: withLogs,
    warnings,
  };
}
