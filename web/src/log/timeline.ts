import type { LogEntry, LogTotals, Task } from '../api/types';

/*
 * Groups a change's log entries by task for the timeline: completions in time order, each
 * with the notes written after it (until the next completion), and marked "reopened" when
 * the task was unchecked afterwards.
 */

export interface TimelineItem {
  entry: LogEntry;
  /** Notes an agent added for this completion. */
  notes: LogEntry[];
  /** The task was unchecked after this completion (checked again later, or still open). */
  reopened: boolean;
}

export interface TaskGroup {
  key: string;
  taskId: string | null;
  taskText: string;
  section: string | null;
  /** False when the task is no longer in the tasks file. */
  inTasks: boolean;
  items: TimelineItem[];
  /** Notes written before any completion of the task. */
  notes: LogEntry[];
}

/** Same identity rule as the server: the task number, or else its normalized text. */
export function taskKey(id: string | null, text: string): string {
  return id ?? text.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function buildTimeline(entries: readonly LogEntry[], tasks: readonly Task[]): TaskGroup[] {
  const groups = new Map<string, TaskGroup>();
  const done = new Map<string, boolean>();
  for (const task of tasks) {
    const key = taskKey(task.id, task.text);
    done.set(key, (done.get(key) ?? false) || task.done);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        taskId: task.id,
        taskText: task.text,
        section: task.section,
        inTasks: true,
        items: [],
        notes: [],
      });
    }
  }
  const sorted = [...entries].sort((a, b) => a.at.localeCompare(b.at));
  for (const entry of sorted) {
    const key = taskKey(entry.taskId, entry.taskText);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        taskId: entry.taskId,
        taskText: entry.taskText,
        section: entry.section,
        inTasks: false,
        items: [],
        notes: [],
      };
      groups.set(key, group);
    }
    if (entry.type === 'note') {
      (group.items.at(-1)?.notes ?? group.notes).push(entry);
    } else {
      group.items.push({ entry, notes: [], reopened: false });
    }
  }
  const result = [...groups.values()].filter(
    (group) => group.items.length > 0 || group.notes.length > 0,
  );
  for (const group of result) {
    group.items.forEach((item, index) => {
      const last = index === group.items.length - 1;
      item.reopened = !last || (group.inTasks && !done.get(group.key));
    });
  }
  return result;
}

/** Totals over several entries: files counted once by path, lines summed. */
export function sumTotals(entries: readonly LogEntry[]): LogTotals {
  const paths = new Set<string>();
  let added = 0;
  let removed = 0;
  for (const entry of entries) {
    for (const file of entry.files ?? []) {
      paths.add(file.path);
      added += file.added ?? 0;
      removed += file.removed ?? 0;
    }
  }
  return { files: paths.size, added, removed };
}

export function formatTotals({ files, added, removed }: LogTotals): string {
  return `${files} ${files === 1 ? 'file' : 'files'}, +${added} −${removed}`;
}

/** Local date and time as `YYYY-MM-DD HH:MM`. */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}
