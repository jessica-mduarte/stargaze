import { watch } from 'chokidar';
import { join, relative, sep } from 'node:path';
import type { Scope } from '../core/project.js';
import { OPENSPEC_DIR } from '../core/root.js';

/**
 * Which part of the model a changed file affects. Paths are relative to `openspec/`
 * with `/` separators. The first matching row wins. This is the single place that maps
 * files to scopes; follow-up changes add rows here (for example `.stargaze/` files). A
 * review file of an active change affects only its review state, and its log file only
 * its log, not the change itself.
 */
export const SCOPE_TABLE: { pattern: RegExp; scopes: (match: RegExpExecArray) => Scope[] }[] = [
  { pattern: /^config\.ya?ml$/, scopes: () => ['*'] },
  { pattern: /^schemas(?:\/|$)/, scopes: () => ['*'] },
  // Dashboard requests, the waiting and session markers.
  { pattern: /^\.stargaze\/requests(?:\/|$)/, scopes: () => ['requests'] },
  // Token use of turns without a change, and of an active change.
  {
    pattern: /^(?:changes\/(?!archive\/)[^/]+\/)?\.stargaze\/usage\.jsonl$/,
    scopes: () => ['usage'],
  },
  { pattern: /^\.stargaze\/gates\.yaml$/, scopes: () => ['gates'] },
  { pattern: /^\.stargaze\/models\.yaml$/, scopes: () => ['models'] },
  { pattern: /^\.stargaze\/priorities\.yaml$/, scopes: () => ['priorities'] },
  { pattern: /^\.stargaze\/lanes\.yaml$/, scopes: () => ['lanes'] },
  // The groups file, or its folder created or deleted.
  { pattern: /^\.stargaze(?:\/groups\.yaml)?$/, scopes: () => ['groups'] },
  { pattern: /^specs(?:\/|$)/, scopes: () => ['specs'] },
  { pattern: /^changes\/archive(?:\/|$)/, scopes: () => ['history'] },
  {
    pattern: /^changes\/([^/]+)\/\.stargaze\/log\.jsonl$/,
    scopes: (match) => [`log:${match[1]!}`],
  },
  {
    pattern: /^changes\/([^/]+)\/\.stargaze\/reviews(?:\/|$)/,
    scopes: (match) => [`reviews:${match[1]!}`],
  },
  {
    pattern: /^changes\/([^/]+)\/\.stargaze\/gates(?:\/|$)/,
    scopes: (match) => [`gates:${match[1]!}`],
  },
  // The folder itself (created or deleted) holds all three.
  {
    pattern: /^changes\/([^/]+)\/\.stargaze$/,
    scopes: (match) => [`reviews:${match[1]!}`, `log:${match[1]!}`, `gates:${match[1]!}`],
  },
  { pattern: /^changes\/([^/]+)(?:\/|$)/, scopes: (match) => [`change:${match[1]!}`] },
];

/** Scopes affected by a file at `path` (relative to `openspec/`); empty when none. */
export function scopesForPath(path: string): Scope[] {
  const normalized = path.split(sep).join('/');
  for (const row of SCOPE_TABLE) {
    const match = row.pattern.exec(normalized);
    if (!match) continue;
    const scopes = row.scopes(match);
    // Group progress depends on its members, active and archived, and member phases on reviews.
    const member = scopes.some(
      (scope) => scope === 'history' || scope.startsWith('change:') || scope.startsWith('reviews:'),
    );
    return member ? [...scopes, 'groups'] : scopes;
  }
  return [];
}

export interface WatchOptions {
  /** How long a file must stay unchanged before its event counts (write settling). */
  settleMs?: number;
  /** Events within this window are reported together. */
  coalesceMs?: number;
}

export interface ProjectWatcher {
  /** Resolves once the initial scan is done and changes are being reported. */
  ready: Promise<void>;
  close(): Promise<void>;
}

/**
 * Watches `<root>/openspec/` and calls `onScopes` with the affected scopes, at most once
 * per coalescing window. The watcher only reads; it never writes to the project.
 */
export function watchProject(
  root: string,
  onScopes: (scopes: Scope[]) => void,
  { settleMs = 200, coalesceMs = 300 }: WatchOptions = {},
): ProjectWatcher {
  const openspecDir = join(root, OPENSPEC_DIR);
  const pending = new Set<Scope>();
  let timer: NodeJS.Timeout | undefined;

  const flush = () => {
    timer = undefined;
    if (pending.size === 0) return;
    const scopes = [...pending];
    pending.clear();
    onScopes(scopes);
  };

  const watcher = watch(openspecDir, {
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: settleMs, pollInterval: Math.min(50, settleMs) },
    ignored: (path) => /(?:^|[\\/])(?:node_modules|\.git)(?:[\\/]|$)/.test(path),
  });

  watcher.on('all', (_event, path) => {
    const scopes = scopesForPath(relative(openspecDir, path));
    if (scopes.length === 0) return;
    for (const scope of scopes) pending.add(scope);
    timer ??= setTimeout(flush, coalesceMs);
  });

  // A watch error (for example a folder that became unreadable) must not stop the dashboard.
  watcher.on('error', () => {});

  const ready = new Promise<void>((resolve) => watcher.once('ready', () => resolve()));

  return {
    ready,
    close: async () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      pending.clear();
      await watcher.close();
    },
  };
}
