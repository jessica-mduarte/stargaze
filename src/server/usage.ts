import { join } from 'node:path';
import type { ChangeModel } from '../core/project.js';
import { OPENSPEC_DIR } from '../core/root.js';
import type { ReaderWarning } from '../core/warnings.js';
import { addUsage, hasUsage, type TurnUsage } from '../stargaze/drivers/driver.js';
import { readUsage, type UsageRecord } from '../stargaze/usage.js';
import { changeDir } from './reviews.js';

/*
 * GET /api/usage?change=: the recorded token use added up per change, and per session within
 * it. The files are read on each request; nothing is kept. Read-only.
 */

/** The `change` value that asks for the turns without a change. */
export const NO_CHANGE = '-';

export interface UsageTotals {
  turns: number;
  /** Turns whose agent reported its tokens; the others add nothing to `usage`. */
  reported: number;
  /** Null when no turn reported any. */
  usage: TurnUsage | null;
  /** When the latest turn ended. */
  lastAt: string;
}

export interface SessionUsage extends UsageTotals {
  sessionId: string | null;
}

export interface ChangeUsage extends UsageTotals {
  /** Null for turns that were not about a change. */
  change: { id: string; name: string; archived: boolean } | null;
  /** The sessions that worked on it, newest first. */
  sessions: SessionUsage[];
}

export interface UsageOverview {
  /** Newest first. */
  usage: ChangeUsage[];
  /** Every change with recorded turns, for the change filter. */
  changes: { id: string; name: string; archived: boolean }[];
  warnings: ReaderWarning[];
}

function totals(records: readonly UsageRecord[]): UsageTotals {
  const sum: UsageTotals = { turns: records.length, reported: 0, usage: null, lastAt: '' };
  for (const { at, input, output, cacheRead, cacheWrite } of records) {
    const usage = { input, output, cacheRead, cacheWrite };
    if (at > sum.lastAt) sum.lastAt = at;
    if (!hasUsage(usage)) continue;
    sum.reported++;
    sum.usage = addUsage(sum.usage, usage);
  }
  return sum;
}

const newestFirst = (a: UsageTotals, b: UsageTotals) => b.lastAt.localeCompare(a.lastAt);

/** Usage of active and archived changes and of turns without one; `change` limits it. */
export function usageOverview(
  root: string,
  changes: readonly ChangeModel[],
  change: string | null,
): UsageOverview {
  const overview: UsageOverview = { usage: [], changes: [], warnings: [] };
  const add = (dir: string, shownAs: string, ref: ChangeUsage['change']) => {
    const { entries, warnings } = readUsage(dir, shownAs);
    if (entries.length === 0 && warnings.length === 0) return;
    if (ref) overview.changes.push(ref);
    if (change !== null && change !== (ref?.id ?? NO_CHANGE)) return;
    overview.warnings.push(...warnings);
    if (entries.length === 0) return;
    const sessions = new Map<string, UsageRecord[]>();
    for (const entry of entries) {
      const key = `${entry.agent} ${entry.sessionId}`;
      sessions.set(key, [...(sessions.get(key) ?? []), entry]);
    }
    overview.usage.push({
      change: ref,
      ...totals(entries),
      sessions: [...sessions.values()]
        .map((records) => ({ sessionId: records[0]!.sessionId, ...totals(records) }))
        .sort(newestFirst),
    });
  };
  for (const model of changes) {
    const { id, name, archived } = model;
    add(changeDir(root, model), model.path, { id, name, archived });
  }
  add(join(root, OPENSPEC_DIR), OPENSPEC_DIR, null);
  overview.usage.sort(newestFirst);
  return overview;
}
