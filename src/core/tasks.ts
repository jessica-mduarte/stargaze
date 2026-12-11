import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findMatchingFiles } from './glob.js';
import type { SchemaDefinition } from './schema.js';
import type { ReaderWarning } from './warnings.js';

export interface Task {
  /** Tasks file the task came from, relative to the change folder (for example `tasks.md`). */
  file: string;
  /** 1-based line number of the checkbox. */
  line: number;
  /** The character inside the checkbox (`x`, `~`, `-` ...), or an empty string for `[ ]` / `[]`. */
  marker: string;
  /** Complete: only `x` or `X`, exactly as OpenSpec counts it. */
  done: boolean;
  /** Shown as in progress (`[~]` or `[-]`); still counts as not complete. */
  inProgress: boolean;
  /** Leading number such as `2.1`, or null when the task has none. */
  id: string | null;
  /** Task text without the number; continuation lines are joined with a space. */
  text: string;
  /** Nesting depth: 0 for top-level tasks, 1 for their sub-tasks, and so on. */
  level: number;
  /** Text of the enclosing `##` heading, or null for tasks before the first one. */
  section: string | null;
}

/**
 * OpenSpec 2.3's task line rule (src/utils/task-progress.ts): a list item (`-`, `*`, `+`,
 * `1.`, `1)`) whose checkbox holds at most one marker character. A one-character label
 * followed by `(` or `[` is a link, not a task.
 */
const TASK_LINE = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s*\[(?:\s*([^\]\s]?)\s*\](?![([])|\s+\])\s*(.*)/;

/** Lines that end a task's text instead of continuing it (OpenSpec's break rule). */
const TEXT_BREAK = new RegExp(
  [
    /^\s*$/,
    /^\s*#{1,6}(?:\s|$)/,
    /^\s*(?:```|~~~)/,
    /^\s*>/,
    /^\s*<[!?]/,
    /^\s*(?:=+|-+)\s*$/,
    /^\s*([-*_])(?:\s*\1){2,}\s*$/,
    /^\s*(?:[-*+]|\d{1,9}[.)])(?:\s|$)/,
  ]
    .map((part) => part.source)
    .join('|'),
);
const HARD_BREAK = /(?<!\\)(?:\\\\)*\\$/;
const SECTION_HEADING = /^ {0,3}##[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE = /^ {0,3}(```|~~~)/;
const TASK_ID = /^(\d+(?:\.\d+)*)\.?\s+(.*)$/;

/** Parses one tasks file. Counts match OpenSpec; ids, sections and nesting are extra detail for display. */
export function parseTasks(content: string, file = 'tasks.md'): Task[] {
  type ParsingTask = Task & { rawText: string };
  const tasks: ParsingTask[] = [];
  let current: ParsingTask | undefined;
  let section: string | null = null;
  let fence: string | null = null;
  let indents: number[] = [];

  for (const [index, line] of content.split('\n').entries()) {
    // Headings inside fenced code are code; task lines still count there, as in OpenSpec.
    const fenceMatch = FENCE.exec(line);
    if (fenceMatch)
      fence = fence === null ? fenceMatch[1]! : fence === fenceMatch[1] ? null : fence;
    const heading = fence === null ? SECTION_HEADING.exec(line.replace(/\r$/, '')) : null;
    if (heading) {
      section = heading[1]!.trim();
      indents = [];
    }

    const match = TASK_LINE.exec(line);
    if (match) {
      const indent = indentWidth(match[1]!);
      while (indents.length > 0 && indents[indents.length - 1]! >= indent) indents.pop();
      const level = indents.length;
      indents.push(indent);

      const marker = match[2] ?? '';
      current = {
        file,
        line: index + 1,
        marker,
        done: marker.toLowerCase() === 'x',
        inProgress: marker === '~' || marker === '-',
        id: null,
        text: '',
        level,
        section,
        rawText: match[3]!.trim(),
      };
      tasks.push(current);
    } else if (current && !TEXT_BREAK.test(line)) {
      const head = HARD_BREAK.test(current.rawText)
        ? current.rawText.slice(0, -1).trimEnd()
        : current.rawText;
      current.rawText = head ? `${head} ${line.trim()}` : line.trim();
    } else {
      current = undefined;
    }
  }

  return tasks.map(({ rawText, ...task }) => {
    const idMatch = TASK_ID.exec(rawText);
    return idMatch
      ? { ...task, id: idMatch[1]!, text: idMatch[2]!.trim() }
      : { ...task, text: rawText };
  });
}

function indentWidth(whitespace: string): number {
  let width = 0;
  for (const char of whitespace) width += char === '\t' ? 4 - (width % 4) : 1;
  return width;
}

/**
 * The tasks files a change's progress is counted from, as OpenSpec picks them: the artifact
 * named by the schema's `apply.tracks`, else the artifact with id `tasks`, else `tasks.md`.
 */
export function trackedTaskFiles(schema: SchemaDefinition | null, changeDir: string): string[] {
  const tracks = schema?.apply?.tracks;
  const artifact =
    tracks !== undefined && tracks !== null
      ? schema?.artifacts.find((a) => a.generates === tracks)
      : schema?.artifacts.find((a) => a.id === 'tasks');
  const files = artifact ? findMatchingFiles(changeDir, artifact.generates) : [];
  return files.length > 0 ? files : ['tasks.md'];
}

export interface ChangeTasks {
  tasks: Task[];
  total: number;
  completed: number;
  inProgress: number;
  warnings: ReaderWarning[];
}

/** Reads every tracked tasks file of a change and adds up the counts. Missing files count as empty. */
export function readChangeTasks(
  schema: SchemaDefinition | null,
  changeDir: string,
  changePath: string,
): ChangeTasks {
  const tasks: Task[] = [];
  const warnings: ReaderWarning[] = [];
  for (const file of trackedTaskFiles(schema, changeDir)) {
    try {
      tasks.push(...parseTasks(readFileSync(join(changeDir, file), 'utf8'), file));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        warnings.push({
          path: `${changePath}/${file}`,
          message: `Could not read tasks file: ${(error as Error).message}`,
        });
      }
    }
  }
  return {
    tasks,
    total: tasks.length,
    completed: tasks.filter((task) => task.done).length,
    inProgress: tasks.filter((task) => task.inProgress).length,
    warnings,
  };
}
