import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Task } from '../core/tasks.js';
import { appendEntries, taskKey } from '../stargaze/logs.js';
import { findActiveChange } from './find-change.js';

/*
 * `stargaze log <change> <task> "<note>"`: an agent's optional note on a task. It appends
 * a `note` entry to the change's log; the dashboard shows it on that task's latest entry.
 * Works whether or not the dashboard is running, and prints one line.
 */

export const LOG_USAGE = `Usage: stargaze log <change> <task> "<note>"

Adds a one-line note to a task's implementation log, for example:
  stargaze log add-login 2.1 "Used bcrypt; rate limit still to do"

<task> is the task's number, or its text for a task without one. Logging works
without notes; the dashboard records each completed task on its own.
`;

/** Longest note kept; longer ones are cut with an ellipsis. */
export const MAX_NOTE = 2000;

export interface LogDeps {
  cwd: string;
  out: (text: string) => void;
  err: (text: string) => void;
  /** User schema folder override (tests). */
  userDir?: string;
  now?: () => Date;
}

export function logCommand(argv: string[], deps: LogDeps): number {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { help: { type: 'boolean', short: 'h' } },
    });
  } catch (error) {
    deps.err(`${(error as Error).message}\n\n${LOG_USAGE}`);
    return 1;
  }
  if (parsed.values.help) {
    deps.out(LOG_USAGE);
    return 0;
  }
  const [name, task, ...rest] = parsed.positionals;
  const note = rest.join(' ').replace(/\s+/g, ' ').trim();
  if (!name || !task || !note) {
    deps.err(LOG_USAGE);
    return 1;
  }

  const found = findActiveChange(deps.cwd, name, deps, 'its log is read-only.');
  if (typeof found === 'string') {
    deps.err(`stargaze: ${found}\n`);
    return 1;
  }
  const { root, change } = found;
  const target = findTask(change.tasks, task);
  if (!target) {
    deps.err(`stargaze: ${name} has no task "${task}".\n`);
    return 1;
  }

  appendEntries(join(root, ...change.path.split('/')), [
    {
      v: 1,
      type: 'note',
      source: 'agent',
      taskId: target.id,
      taskText: target.text,
      section: target.section,
      at: (deps.now?.() ?? new Date()).toISOString(),
      note: note.length > MAX_NOTE ? `${note.slice(0, MAX_NOTE - 1)}…` : note,
    },
  ]);
  deps.out(`${name}: note added to ${target.id ?? `"${target.text}"`}\n`);
  return 0;
}

/** The task with that number, or else the one whose text matches (spacing and case aside). */
function findTask(tasks: readonly Task[], wanted: string): Task | undefined {
  return (
    tasks.find((task) => task.id === wanted) ??
    tasks.find((task) => taskKey(task) === taskKey({ id: null, text: wanted }))
  );
}
