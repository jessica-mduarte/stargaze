import { useContext, useState } from 'preact/hooks';
import { useApi, useLanes } from '../api/hooks';
import type { LaneSession } from '../api/live';
import { postJson } from '../api/post';
import type { AgentId, AgentRequest, RequestsResponse, SessionSnapshot } from '../api/types';
import { readStored, store } from '../stored';
import { Icon } from '../theme/icons';
import { SESSION_DOTS } from '../theme/states';
import { choiceBody, ModelPicker, pickAgent, useAgentChoice } from './agent-choice';
import { KIND_LABELS } from './requests';
import { isRunning, PanelContext } from './session';

/*
 * The lanes beside the conversation (add-agent-lanes D9): a narrow strip with each lane's
 * number and state, which opens into a list with its agent, model and request, and "Add lane".
 */

export const laneName = (id: string) => id.replace(/^lane-/, 'Lane ');

export const requestTitle = (request: AgentRequest) =>
  `#${request.id} ${KIND_LABELS[request.kind]}`;

/** The request the session's current turn works on; none between turns or for typed text. */
export function currentRequest(session: SessionSnapshot): number | undefined {
  if (session.state !== 'busy' && session.state !== 'waiting') return undefined;
  for (const entry of [...session.entries].reverse()) {
    if (entry.kind === 'turn') return undefined;
    if (entry.kind === 'user' && entry.requestId !== undefined) return entry.requestId;
  }
  return undefined;
}

const STATE_TEXT: Record<SessionSnapshot['state'], string> = {
  none: 'Not started',
  starting: 'Starting',
  ready: 'Ready',
  busy: 'Working',
  waiting: 'Waiting for you',
  stopped: 'Stopped',
  ended: 'Ended',
};

export const LANES_KEY = 'stargaze.lanes';

export function LanesSidebar({ current }: { current: string }) {
  const lanes = useLanes() ?? [];
  const requests = useApi<RequestsResponse>('/api/requests').data?.requests ?? [];
  const { openLane } = useContext(PanelContext);
  const [open, setOpen] = useState(() => readStored(LANES_KEY) === 'open');
  const [adding, setAdding] = useState(false);
  const toggle = (next: boolean) => {
    store(LANES_KEY, next ? 'open' : 'closed');
    setOpen(next);
    setAdding(false);
  };
  const select = (id: string) => {
    openLane(id);
    // On a phone the open list covers the conversation.
    if (window.matchMedia('(max-width: 767px)').matches) toggle(false);
  };
  const label = open ? 'Hide lane details' : 'Show lane details';
  return (
    <nav
      aria-label="Lanes"
      class={`flex shrink-0 flex-col gap-1 overflow-y-auto border-r border-border-subtle bg-surface-muted py-2 text-sm ${
        open ? 'px-2 max-md:absolute max-md:inset-0 max-md:z-10 md:w-52' : 'w-12 items-center px-1'
      }`}
    >
      <div class={`flex w-full items-center ${open ? 'justify-between pl-2' : 'justify-center'}`}>
        {open && <h3 class="font-semibold">Lanes</h3>}
        <button
          type="button"
          aria-expanded={open}
          aria-label={label}
          title={label}
          class="rounded-md p-1.5"
          onClick={() => toggle(!open)}
        >
          <Icon name="chevron-down" size={16} class={open ? '-rotate-90' : 'rotate-90'} />
        </button>
      </div>
      <ul class="flex w-full flex-col gap-1">
        {lanes.map((lane) => (
          <li key={lane.id}>
            <LaneButton
              lane={lane}
              request={requests.find((item) => item.id === currentRequest(lane.session))}
              open={open}
              selected={lane.id === current}
              onSelect={() => select(lane.id)}
            />
          </li>
        ))}
      </ul>
      {adding ? (
        <AddLane onClose={() => setAdding(false)} />
      ) : (
        <button
          type="button"
          aria-label="Add lane"
          title="Add lane"
          class={`flex items-center gap-2 rounded-md text-text-muted ${open ? 'px-2 py-1.5' : 'p-2'}`}
          onClick={() => {
            toggle(true);
            setAdding(true);
          }}
        >
          <Icon name="plus" size={16} />
          {open && 'Add lane'}
        </button>
      )}
    </nav>
  );
}

function LaneButton({
  lane,
  request,
  open,
  selected,
  onSelect,
}: {
  lane: LaneSession;
  request: AgentRequest | undefined;
  open: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const browser = useAgentChoice();
  const { state } = lane.session;
  // Without lanes of its own, the project's lane takes what this browser remembers.
  const { agent: id, model } = lane.agent
    ? lane
    : isRunning(lane.session)
      ? lane.session
      : { agent: browser.chosen, model: browser.model };
  const name = browser.agents?.find((item) => item.id === id)?.name;
  const modelName = (id && browser.models?.[id]?.find((item) => item.id === model)?.name) || model;
  const agent = name && modelName ? `${name} · ${modelName}` : name;
  const dot = (
    <span aria-hidden="true" class={`h-2 w-2 shrink-0 rounded-full ${SESSION_DOTS[state]}`} />
  );
  const frame = `w-full rounded-md border ${selected ? 'border-border bg-surface' : 'border-transparent'}`;
  if (!open) {
    const label = `${laneName(lane.id)}: ${STATE_TEXT[state]}`;
    return (
      <button
        type="button"
        aria-current={selected ? 'true' : undefined}
        aria-label={label}
        title={agent ? `${label} (${agent})` : label}
        onClick={onSelect}
        class={`${frame} flex flex-col items-center gap-1 py-2`}
      >
        <span class={selected ? 'font-semibold' : 'text-text-muted'}>
          {lane.id.replace(/^lane-/, '')}
        </span>
        {dot}
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
      class={`${frame} flex flex-col gap-0.5 px-2 py-1.5 text-left`}
    >
      <span class="flex w-full items-center gap-2">
        {dot}
        <span class="font-semibold">{laneName(lane.id)}</span>{' '}
        <span
          class={`ml-auto text-xs ${state === 'waiting' ? 'font-semibold text-warning' : 'text-text-muted'}`}
        >
          {STATE_TEXT[state]}
        </span>
      </span>
      {agent && <span class="text-xs text-text-muted">{agent}</span>}
      {request && (
        <span class="w-full text-xs">
          {requestTitle(request)}
          {request.change && (
            <span class="block truncate text-text-muted" title={request.change}>
              {request.change}
            </span>
          )}
        </span>
      )}
    </button>
  );
}

function AddLane({ onClose }: { onClose: () => void }) {
  const browser = useAgentChoice();
  const { agents, chosen } = browser;
  const [picked, pick] = useState<{ agent: AgentId; model: string | null } | null>(null);
  // With a single installed agent there is nothing to choose (add-agent-lanes D11).
  const agent = pickAgent(agents ?? [], picked?.agent ?? null);
  const model = picked?.model ?? null;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      // The first time, the lane the project already has is saved with this browser's choice.
      await postJson('/api/lanes', {
        ...choiceBody(agent, model),
        ...(chosen ? { first: chosen } : {}),
        ...(browser.model ? { firstModel: browser.model } : {}),
      });
      onClose();
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  };
  return (
    <form
      aria-label="New lane"
      class="flex flex-col gap-2 rounded-md border border-border bg-surface p-2"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <span class="font-semibold">New lane</span>
      <ModelPicker
        choice={{
          ...browser,
          chosen: agent,
          model,
          choose: (next, wanted) => pick({ agent: next, model: wanted ?? null }),
        }}
      />
      <span class="flex gap-2">
        <button
          type="submit"
          disabled={!agent || busy}
          class="rounded-md border border-accent bg-accent px-2 py-0.5 text-accent-contrast disabled:opacity-50"
        >
          Add
        </button>
        <button type="button" class="rounded-md border border-border px-2 py-0.5" onClick={onClose}>
          Cancel
        </button>
      </span>
      {error && (
        <span role="alert" class="text-warning">
          {error}
        </span>
      )}
    </form>
  );
}
