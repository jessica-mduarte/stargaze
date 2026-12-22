import { join } from 'node:path';
import { changeFolder } from '../core/changes.js';
import type { ChangeModel } from '../core/project.js';
import type { Task } from '../core/tasks.js';
import { diffCheckpoints, takeCheckpoint, type GitProject } from './git-checkpoint.js';
import {
  appendEntries,
  readLog,
  taskKey,
  totalsOf,
  type LogEntry,
  type LogFile,
  type NoStatsReason,
} from './logs.js';

/*
 * Turns task checkboxes into log entries. The service remembers which tasks of each
 * active change were complete the last time it looked. When a reader update shows a task
 * going from not complete to `x`, it takes one git checkpoint for that update and
 * appends a `task-complete` entry: the files changed since the previous checkpoint go on
 * the first completed task, and the others of the same update are marked as sharing it.
 * A task going back to not complete writes nothing (the view shows its entries as
 * reopened); checking it again later writes a new entry.
 */

export interface LogServiceOptions {
  root: string;
  /** The project's git work tree, or null without git (may still be being looked up). */
  git: GitProject | null | Promise<GitProject | null>;
  now?: () => Date;
  /** Called when a checkpoint or a log write fails; the service keeps going. */
  onError?: (error: unknown) => void;
}

interface Completion {
  change: ChangeModel;
  task: Task;
}

export class LogService {
  /** Per active change: how many tasks with each key are complete. */
  private known = new Map<string, Map<string, number>>();
  private lastTree: string | null = null;
  /** Updates are handled one at a time, in order. */
  private queue: Promise<void> = Promise.resolve();
  private readonly now: () => Date;
  private readonly git: Promise<GitProject | null>;

  constructor(private readonly options: LogServiceOptions) {
    this.now = options.now ?? (() => new Date());
    this.git = Promise.resolve(options.git).catch(() => null);
  }

  /**
   * Catches up and starts watching: each complete task without an entry (completed while
   * no dashboard was running) gets a `reconciled` entry, the current task states are
   * remembered, and the first checkpoint is taken in the background. Completions seen
   * before that checkpoint is done wait for it.
   */
  start(changes: readonly ChangeModel[]): Promise<void> {
    for (const change of changes) {
      this.known.set(change.id, completeCounts(change.tasks));
      try {
        this.reconcile(change);
      } catch (error) {
        this.options.onError?.(error);
      }
    }
    return this.enqueue(async () => {
      const git = await this.git;
      if (git) this.lastTree = await takeCheckpoint(git);
    });
  }

  /** Adds a `reconciled` entry for each complete task the change's log has no entry for. */
  private reconcile(change: ChangeModel): void {
    const dir = join(this.options.root, change.path);
    const logged = new Map<string, number>();
    for (const entry of readLog(dir).entries) {
      if (entry.type !== 'note') logged.set(taskKey(entry), (logged.get(taskKey(entry)) ?? 0) + 1);
    }
    let at: string | undefined;
    const missing: LogEntry[] = [];
    for (const task of change.tasks) {
      if (!task.done) continue;
      const count = logged.get(taskKey(task)) ?? 0;
      if (count > 0) {
        logged.set(taskKey(task), count - 1);
        continue;
      }
      missing.push({
        v: 1,
        type: 'reconciled',
        source: 'startup',
        taskId: task.id,
        taskText: task.text,
        section: task.section,
        at: (at ??= this.now().toISOString()),
      });
    }
    appendEntries(dir, missing);
  }

  /**
   * Compares the active changes with what the service last saw and logs each newly
   * completed task. Detection happens at once; checkpoint and writing follow in order.
   */
  update(changes: readonly ChangeModel[]): Promise<void> {
    const completions: Completion[] = [];
    const seen = new Set<string>();
    for (const change of changes) {
      seen.add(change.id);
      const now = completeCounts(change.tasks);
      const before = this.known.get(change.id);
      this.known.set(change.id, now);
      // A change seen for the first time is remembered as it is: its checked tasks were
      // not completed while the service was watching.
      if (!before) continue;
      const pending = new Map<string, number>();
      for (const [key, count] of now) {
        const added = count - (before.get(key) ?? 0);
        if (added > 0) pending.set(key, added);
      }
      for (const task of change.tasks) {
        const key = taskKey(task);
        const left = pending.get(key) ?? 0;
        if (!task.done || left === 0) continue;
        pending.set(key, left - 1);
        completions.push({ change, task });
      }
    }
    for (const id of [...this.known.keys()]) if (!seen.has(id)) this.known.delete(id);
    if (completions.length === 0) return this.queue;
    return this.enqueue(() => this.record(completions));
  }

  /** Resolves when every update so far has been written. */
  idle(): Promise<void> {
    return this.queue;
  }

  private enqueue(work: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(work).catch((error: unknown) => this.options.onError?.(error));
    return this.queue;
  }

  private async record(completions: Completion[]): Promise<void> {
    const at = this.now().toISOString();
    const stats = await this.stats();
    const first = completions[0]!;
    const byChange = new Map<ChangeModel, LogEntry[]>();
    completions.forEach(({ change, task }, index) => {
      const entry: LogEntry = {
        v: 1,
        type: 'task-complete',
        source: 'watcher',
        taskId: task.id,
        taskText: task.text,
        section: task.section,
        at,
      };
      if (index === 0) {
        if ('files' in stats) {
          entry.files = stats.files;
          entry.totals = totalsOf(stats.files);
        } else {
          entry.noStats = stats.reason;
        }
      } else {
        const key = taskKey(first.task);
        entry.sharedWith = first.change === change ? key : `${first.change.id}:${key}`;
      }
      byChange.set(change, [...(byChange.get(change) ?? []), entry]);
    });
    for (const [change, entries] of byChange) {
      // The change may have been archived or deleted during the checkpoint.
      const dir = changeFolder(this.options.root, change.id);
      if (dir) appendEntries(dir, entries);
    }
  }

  /** Files changed since the previous checkpoint, measured with a new one. */
  private async stats(): Promise<{ files: LogFile[] } | { reason: NoStatsReason }> {
    const git = await this.git;
    if (!git) return { reason: 'no-git' };
    try {
      const tree = await takeCheckpoint(git);
      const previous = this.lastTree;
      this.lastTree = tree;
      if (previous === null) return { reason: 'git-error' };
      return { files: await diffCheckpoints(git, previous, tree) };
    } catch (error) {
      this.options.onError?.(error);
      return { reason: 'git-error' };
    }
  }
}

function completeCounts(tasks: readonly Task[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (task.done) counts.set(taskKey(task), (counts.get(taskKey(task)) ?? 0) + 1);
  }
  return counts;
}
