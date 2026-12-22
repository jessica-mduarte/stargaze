import { join } from 'node:path';
import type { Task } from '../core/tasks.js';
import type { ReaderWarning } from '../core/warnings.js';
import { appendJsonLines, readJsonLines } from './jsonl.js';

/*
 * The implementation log store: `<change>/.stargaze/log.jsonl`, one JSON entry per line.
 * Entries are only ever appended, so the file reads well in git and two writers (the
 * dashboard and the `stargaze log` command) never overwrite each other. A line that is
 * not a valid entry is skipped with a warning; the others are still shown.
 */

export type LogEntryType = 'task-complete' | 'reconciled' | 'note';

/** Who wrote the entry: the running dashboard, its startup catch-up, or an agent's command. */
export type LogSource = 'watcher' | 'startup' | 'agent';

export type FileStatus = 'added' | 'modified' | 'deleted' | 'renamed';

export interface LogFile {
  /** Relative to the project root, with `/` separators; the new path for a rename. */
  path: string;
  status: FileStatus;
  /** For a rename: the old path. */
  from?: string;
  /** Line counts; null for binary files, which git does not count in lines. */
  added: number | null;
  removed: number | null;
}

export interface LogTotals {
  files: number;
  added: number;
  removed: number;
}

/** Why an entry has no file statistics, when it could have had them. */
export type NoStatsReason = 'no-git' | 'git-error';

export interface LogEntry {
  v: 1;
  type: LogEntryType;
  source: LogSource;
  /** The task's number, such as `2.1`, or null for an unnumbered task. */
  taskId: string | null;
  taskText: string;
  section: string | null;
  /** ISO time. */
  at: string;
  files?: LogFile[];
  totals?: LogTotals;
  /** Set when this task was checked in the same save as another: that task's key (see `taskKey`). Its entry holds the statistics. */
  sharedWith?: string;
  noStats?: NoStatsReason;
  note?: string;
}

export function logPath(changeDir: string): string {
  return join(changeDir, '.stargaze', 'log.jsonl');
}

/** A task's identity across edits: its number, or else its text with spacing and case normalized. */
export function taskKey(
  task: Pick<Task, 'id' | 'text'> | Pick<LogEntry, 'taskId' | 'taskText'>,
): string {
  const id = 'id' in task ? task.id : task.taskId;
  const text = 'text' in task ? task.text : task.taskText;
  return id ?? text.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function totalsOf(files: readonly LogFile[]): LogTotals {
  return {
    files: files.length,
    added: files.reduce((sum, file) => sum + (file.added ?? 0), 0),
    removed: files.reduce((sum, file) => sum + (file.removed ?? 0), 0),
  };
}

/**
 * Every readable entry of a change's log, oldest first. Unreadable lines are skipped and
 * reported in one warning. A change without a log has no entries and no warnings.
 */
export function readLog(
  changeDir: string,
  changePath = '',
): { entries: LogEntry[]; warnings: ReaderWarning[] } {
  const shownAs = `${changePath}${changePath ? '/' : ''}.stargaze/log.jsonl`;
  return readJsonLines(logPath(changeDir), shownAs, isEntry);
}

/** Appends entries in one write; see `appendJsonLines`. */
export function appendEntries(changeDir: string, entries: readonly LogEntry[]): void {
  appendJsonLines(logPath(changeDir), entries);
}

const TYPES: readonly string[] = ['task-complete', 'reconciled', 'note'];
const SOURCES: readonly string[] = ['watcher', 'startup', 'agent'];
const STATUSES: readonly string[] = ['added', 'modified', 'deleted', 'renamed'];

function isEntry(value: unknown): value is LogEntry {
  const entry = value as Partial<LogEntry> | null;
  return (
    typeof entry === 'object' &&
    entry !== null &&
    entry.v === 1 &&
    TYPES.includes(entry.type as string) &&
    SOURCES.includes(entry.source as string) &&
    (entry.taskId === null || typeof entry.taskId === 'string') &&
    typeof entry.taskText === 'string' &&
    (entry.section === null || typeof entry.section === 'string') &&
    typeof entry.at === 'string' &&
    !Number.isNaN(Date.parse(entry.at)) &&
    (entry.files === undefined || (Array.isArray(entry.files) && entry.files.every(isFile))) &&
    (entry.note === undefined || typeof entry.note === 'string') &&
    (entry.sharedWith === undefined || typeof entry.sharedWith === 'string')
  );
}

function isFile(value: unknown): value is LogFile {
  const file = value as Partial<LogFile> | null;
  const count = (n: unknown) =>
    n === null || (typeof n === 'number' && Number.isInteger(n) && n >= 0);
  return (
    typeof file === 'object' &&
    file !== null &&
    typeof file.path === 'string' &&
    STATUSES.includes(file.status as string) &&
    count(file.added) &&
    count(file.removed)
  );
}
