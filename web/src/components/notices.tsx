import { useContext } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi, useLanes } from '../api/hooks';
import type { ActiveChangeListItem, AgentRequest, WorkOrderResponse } from '../api/types';
import { Icon } from '../theme/icons';
import { PAUSE_STATES, SESSION_DOTS } from '../theme/states';
import { PausedLinks, PausedRequest } from './handoff';
import { laneName } from './lane-name';
import { currentRequest, requestTitle } from './lanes';
import { NextStepLine } from './next-step';
import { PanelContext } from './session';

/*
 * The Notices window on Home (add-agent-lanes D9): above, the next action to take; below, the
 * lanes whose agent waits for the user, and the paused requests.
 */

/**
 * The change to act on: the first in the user's work order that nothing is queued or running
 * for. One that is ready to implement but waits for another change is passed over.
 */
export function recommended(
  order: WorkOrderResponse['changes'],
  changes: ActiveChangeListItem[],
  requested: ReadonlySet<string | null>,
): ActiveChangeListItem | undefined {
  for (const { name, dependsOn } of order) {
    const change = changes.find((item) => item.id === name);
    if (!change || requested.has(name)) continue;
    const implement = change.phase === 'approved' || change.phase === 'applying';
    if (implement && dependsOn.some((item) => item.state !== 'archived')) continue;
    return change;
  }
  return undefined;
}

export function Notices({
  changes,
  requests,
}: {
  changes: ActiveChangeListItem[];
  requests: AgentRequest[];
}) {
  const lanes = useLanes() ?? [];
  const order = useApi<WorkOrderResponse>('/api/priorities');
  const { openLane } = useContext(PanelContext);
  const running = lanes.map((lane) => currentRequest(lane.session));
  const requested = new Set(
    requests
      .filter(
        ({ id, state }) => ['queued', 'paused', 'taken'].includes(state) || running.includes(id),
      )
      .map((request) => request.change),
  );
  const next = recommended(order.data?.changes ?? [], changes, requested);
  const waiting = lanes.filter((lane) => lane.session.state === 'waiting');
  const paused = requests.filter((request) => request.state === 'paused');
  return (
    <section
      aria-labelledby="notices"
      class="min-w-0 overflow-hidden rounded-md border border-border bg-surface text-sm lg:col-start-2 lg:row-start-1"
    >
      <div class="border-b border-border bg-surface-muted px-3 py-2">
        <h2 id="notices" class="text-base font-semibold">
          Notices
        </h2>
      </div>
      <div class="flex flex-col gap-1 px-3 py-2">
        {next ? (
          <>
            <Link href={`/changes/${encodeURIComponent(next.id)}`} class="self-start font-medium">
              {next.name}
            </Link>
            {/* The key drops "Sent as request" when the recommendation moves on. */}
            <NextStepLine key={next.id} change={next} />
          </>
        ) : (
          <p class="text-text-muted">
            {order.data || order.error ? 'No action to recommend now.' : 'Loading…'}
          </p>
        )}
      </div>
      <div class="border-t border-border px-3 py-2" aria-live="polite">
        {waiting.length + paused.length === 0 ? (
          <p class="text-text-muted">No lane is waiting for you.</p>
        ) : (
          <ul class="flex flex-col gap-2">
            {waiting.map((lane) => {
              const id = currentRequest(lane.session);
              const request = requests.find((item) => item.id === id);
              return (
                <li key={lane.id} class="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    class={`h-2 w-2 shrink-0 rounded-full ${SESSION_DOTS.waiting}`}
                  />
                  <span class="min-w-0 flex-1">
                    <span class="font-semibold text-warning">
                      {laneName(lane.id)} is waiting for you
                    </span>
                    {request && (
                      <span class="block truncate text-xs text-text-muted">
                        {requestTitle(request)}
                        {request.change && ` · ${request.change}`}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={`Answer ${laneName(lane.id)}`}
                    class="rounded-md border border-accent bg-accent px-2 py-0.5 text-accent-contrast"
                    onClick={() => openLane(lane.id)}
                  >
                    Answer
                  </button>
                </li>
              );
            })}
            {paused.map((request) => {
              const look = PAUSE_STATES[request.pause ?? 'unfinished'];
              return (
                <li key={request.id} class="flex flex-col gap-2">
                  <span class="flex items-center gap-2">
                    <Icon name={look.icon} size={14} class={`shrink-0 ${look.ink}`} />
                    <span class="min-w-0 flex-1">
                      <span class="font-semibold">
                        {requestTitle(request)}: <span class={look.ink}>{look.label}</span>
                      </span>
                      <Link
                        href={`/changes/${encodeURIComponent(request.change ?? '')}`}
                        class="block truncate text-xs"
                      >
                        {request.change}
                      </Link>
                    </span>
                  </span>
                  <PausedLinks request={request} />
                  <PausedRequest request={request} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
