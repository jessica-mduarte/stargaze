import type { TurnUsage } from '../api/types';

/* Token counts in words, for the conversation panel and the Usage view. Never money. */

export const NOT_REPORTED = 'not reported by this agent';

/** `940`, `12.0k`, `1.2M`; a dash for a number the agent did not report. */
export function formatTokens(count: number | null): string {
  if (count === null) return '–';
  if (count < 1000) return String(count);
  // From 999,950 on, one decimal would round up to "1000.0k".
  return count < 999_950 ? `${(count / 1000).toFixed(1)}k` : `${(count / 1e6).toFixed(1)}M`;
}

/** Tokens read from and written to the cache; they are not part of the input. */
export const cachedTokens = ({ cacheRead, cacheWrite }: TurnUsage): number | null =>
  cacheRead === null && cacheWrite === null ? null : (cacheRead ?? 0) + (cacheWrite ?? 0);

export const usageText = (usage: TurnUsage | null | undefined): string =>
  !usage
    ? NOT_REPORTED
    : `${formatTokens(usage.input)} in · ${formatTokens(usage.output)} out · ${formatTokens(cachedTokens(usage))} cached`;
