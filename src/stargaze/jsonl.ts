import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs';
import { dirname } from 'node:path';
import type { ReaderWarning } from '../core/warnings.js';

/*
 * Append-only JSON Lines files (`log.jsonl`, `usage.jsonl`): one entry per line. A line that
 * is not a valid entry is skipped with a warning; the others are still read.
 */

/** Every valid entry of a file, in order; `shownAs` names the file in the warning. */
export function readJsonLines<T>(
  path: string,
  shownAs: string,
  isValid: (value: unknown) => value is T,
): { entries: T[]; warnings: ReaderWarning[] } {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return { entries: [], warnings: [] };
  }
  const entries: T[] = [];
  const bad: number[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.trim() === '') return;
    try {
      const entry: unknown = JSON.parse(line);
      if (!isValid(entry)) throw new Error('not an entry');
      entries.push(entry);
    } catch {
      bad.push(index + 1);
    }
  });
  const warnings: ReaderWarning[] =
    bad.length === 0
      ? []
      : [
          {
            path: shownAs,
            message: `Skipped ${bad.length === 1 ? 'one unreadable entry' : `${bad.length} unreadable entries`} (line ${bad.join(', ')}).`,
          },
        ];
  return { entries, warnings };
}

/**
 * Appends entries in one write. If the file's last line was cut short (no final newline),
 * the new entries start on a fresh line so they stay readable.
 */
export function appendJsonLines(path: string, entries: readonly unknown[]): void {
  if (entries.length === 0) return;
  mkdirSync(dirname(path), { recursive: true });
  const lines = entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n';
  appendFileSync(path, (endsMidLine(path) ? '\n' : '') + lines);
}

function endsMidLine(path: string): boolean {
  let size: number;
  try {
    size = statSync(path).size;
  } catch {
    return false;
  }
  if (size === 0) return false;
  const last = Buffer.alloc(1);
  const handle = openSync(path, 'r');
  try {
    readSync(handle, last, 0, 1, size - 1);
  } finally {
    closeSync(handle);
  }
  return last[0] !== 0x0a;
}
