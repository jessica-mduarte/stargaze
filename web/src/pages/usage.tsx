import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useLatest } from '../api/hooks';
import type { UsageResponse, UsageTotals } from '../api/types';
import { WarningList } from '../components/progress';
import { formatTime } from '../log/timeline';
import { cachedTokens, formatTokens, NOT_REPORTED } from '../log/usage';
import { ChangeFilter } from './logs';

/*
 * The Usage view of the Logs page: the tokens the agent reported, per change and per session
 * within it, newest first. Tokens only, never money.
 */

/** The server's filter value for turns without a change. */
const NO_CHANGE = '-';

export function UsageView() {
  const [change, setChange] = useState('');
  const { data, error } = useLatest<UsageResponse>(
    `/api/usage${change ? `?change=${encodeURIComponent(change)}` : ''}`,
  );
  if (!data) return error ? <p class="text-error">Could not read the usage: {error}</p> : null;
  return (
    <>
      <div class="flex">
        <ChangeFilter changes={data.changes} value={change} onChange={setChange}>
          <option value={NO_CHANGE}>No change</option>
        </ChangeFilter>
      </div>
      <WarningList warnings={data.warnings} />
      {data.usage.length === 0 ? (
        <p class="text-text-muted">
          {change
            ? 'No turns match.'
            : 'No usage yet. It is recorded when a turn of a dashboard session ends.'}
        </p>
      ) : (
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="text-text-muted">
              <tr>
                <th>Change and sessions</th>
                {['Turns', 'Input', 'Output', 'Cached'].map((name) => (
                  <th key={name} class="px-3 text-right">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            {data.usage.map(({ change: ref, sessions, ...totals }) => (
              <tbody key={ref?.id ?? NO_CHANGE} class="border-t border-border">
                <tr class="font-semibold">
                  <th scope="row" class="py-2">
                    {ref ? (
                      <Link
                        href={`/${ref.archived ? 'history' : 'changes'}/${encodeURIComponent(ref.id)}`}
                        class="font-mono"
                      >
                        {ref.name}
                      </Link>
                    ) : (
                      'No change'
                    )}
                    {ref?.archived && <span class="text-text-muted"> (archived)</span>}
                  </th>
                  <Counts {...totals} />
                </tr>
                {sessions.map((session, index) => (
                  <tr key={index} class="text-text-muted">
                    <th scope="row" class="py-1 pl-4 font-normal">
                      Session <span class="font-mono">{session.sessionId?.slice(0, 8)}</span> ·{' '}
                      {formatTime(session.lastAt)}
                    </th>
                    <Counts {...session} />
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </>
  );
}

/** The number cells of a row. */
function Counts({ turns, reported, usage }: UsageTotals) {
  const cell = 'px-3 text-right tabular-nums';
  return (
    <>
      <td class={cell}>
        {turns}
        {usage && reported < turns && ` (${turns - reported} not reported)`}
      </td>
      {usage ? (
        [usage.input, usage.output, cachedTokens(usage)].map((count, index) => (
          <td key={index} class={cell}>
            {formatTokens(count)}
          </td>
        ))
      ) : (
        <td class={cell} colSpan={3}>
          {NOT_REPORTED}
        </td>
      )}
    </>
  );
}
