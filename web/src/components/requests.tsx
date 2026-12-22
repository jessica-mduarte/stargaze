import { useState } from 'preact/hooks';
import type { Delegation } from '../../../src/stargaze/delegation';
import { Link } from 'wouter-preact';
import { useApi, useLanes, useSession } from '../api/hooks';
import { useAgentChoice, useLaneChoice } from './agent-choice';
import { SentWarning, useRefusal } from './gate-notice';
import { DelegatedLine, delegateBody, DelegationFields } from './delegation';
import { PausedLinks, PausedRequest } from './handoff';
import { laneName } from './lane-name';
import { modelName, RequestModel } from './request-model';
import { isRunning, SessionStatus } from './session';
import { postJson } from '../api/post';
import { Icon } from '../theme/icons';
import { PAUSE_STATES, StateMark } from '../theme/states';
import type {
  AgentRequest,
  AgentStatus,
  ModelChoice,
  ModelDefaultsResponse,
  ProjectResponse,
  RequestKind,
  RequestState,
  SectionProgress,
  Task,
} from '../api/types';

/*
 * Requests to the agent: the list, the agent connection line and the request form. A request
 * is delivered into the user's connected Claude Code session, where it reads like typed text;
 * the agent's answer appears in that session, and its work shows in the change's files.
 */

/** What the user types into a Claude Code session to connect it. */
export const CONNECT_LINE = '! stargaze connect';

export const KIND_LABELS: Record<RequestKind, string> = {
  propose: 'New change',
  explore: 'Question',
  revise: 'Revise plan',
  implement: 'Implement',
  verify: 'Verify',
  archive: 'Archive',
  other: 'Other',
  onboard: 'Project setup',
};

const STATE_LABELS: Record<RequestState, string> = {
  queued: 'Queued',
  sent: 'Sent to agent',
  taken: 'Agent working',
  paused: 'Paused',
  done: 'Done',
  cancelled: 'Cancelled',
};

function time(iso: string | undefined): string {
  return iso ? new Date(iso).toLocaleString() : '';
}

const MOVES = [
  { to: 'top', icon: 'arrow-up-to-line', label: 'Move to the top' },
  { to: 'up', icon: 'chevron-up', label: 'Move up' },
  { to: 'down', icon: 'chevron-down', label: 'Move down' },
] as const;

const names = (requests: number[]) => requests.map((id) => `request #${id}`).join(' and ');

/** Why a queued request has not started. With one lane, a busy lane is a busy agent. */
function waitingText(
  waiting: NonNullable<AgentRequest['waiting']>,
  lanes: number,
  model: string,
): string {
  switch (waiting.reason) {
    case 'no-agent':
      return 'No agent connected';
    case 'code-running':
      return `Waits for request #${waiting.request}, which changes the project code`;
    case 'scope-conflict':
      return waiting.change
        ? `Waits for request #${waiting.request}: both need the ${waiting.change} change folder`
        : `Waits for request #${waiting.request}: one of them needs the whole project`;
    case 'model':
      if (!waiting.running) return `No running lane has ${model}`;
      return waiting.requests.length > 0
        ? `Waits for ${model}, which works on ${names(waiting.requests)}`
        : `Waits for ${model} to be free`;
    case 'lane-busy':
      return waiting.requests.length > 0
        ? `Waits for ${laneName(waiting.lane)}, which works on ${names(waiting.requests)}`
        : `Waits for ${laneName(waiting.lane)} to be free`;
    case 'lane-stopped':
      return `${laneName(waiting.lane)} is not running`;
    case 'lane-missing':
      return `${laneName(waiting.lane)} no longer exists`;
    case 'conversation-ended':
      return `The conversation in ${laneName(waiting.lane)} has ended: cancel this request`;
    case 'wait-agent':
      return 'Waits: an agent running stargaze request wait serves the queue';
    case 'no-lane': {
      const requests = names(waiting.requests);
      if (lanes < 2) return `Waits for ${requests || 'the agent to be free'}`;
      return requests ? `No lane is free: waits for ${requests}` : 'No lane is free';
    }
  }
}

/**
 * What the agent works on, what is paused, then the queue in the order it will run, then the others, newest
 * first. `limitFinished` keeps unfinished ones plus that many others. `movable` adds the move
 * buttons: only for a list that holds the whole queue.
 */
export function RequestList({
  requests,
  showChange = true,
  limitFinished,
  movable = false,
}: {
  requests: AgentRequest[];
  showChange?: boolean;
  limitFinished?: number;
  movable?: boolean;
}) {
  const newest = [...requests].reverse();
  const queue = requests
    .filter((request) => request.state === 'queued')
    .sort((a, b) => a.order - b.order || a.id - b.id);
  const working = ({ state, options }: AgentRequest) =>
    state === 'taken' || (state === 'sent' && options.delegate !== undefined);
  const open = [
    ...newest.filter(working),
    ...newest.filter((request) => request.state === 'paused'),
    ...queue,
  ];
  const finished = newest.filter((request) => !open.includes(request));
  const shown = [...open, ...finished.slice(0, limitFinished ?? finished.length)];
  if (shown.length === 0) return null;
  return (
    <section class="flex flex-col gap-2" aria-labelledby="requests-heading">
      <h2 id="requests-heading" class="text-lg font-semibold">
        Requests to the agent
      </h2>
      <ul class="flex flex-col gap-2" aria-label="Requests">
        {shown.map((request) => (
          <RequestItem
            key={request.id}
            request={request}
            showChange={showChange}
            place={
              movable && queue.length > 1 && request.state === 'queued'
                ? { first: request === queue[0], last: request === queue.at(-1) }
                : undefined
            }
          />
        ))}
      </ul>
    </section>
  );
}

function RequestItem({
  request,
  showChange,
  place,
}: {
  request: AgentRequest;
  showChange: boolean;
  /** Where it is in the queue, for the move buttons; none when it cannot be moved. */
  place?: { first: boolean; last: boolean };
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (action: 'cancel' | 'resend' | 'move' | 'start-lane', body = {}) => {
    setBusy(true);
    setError(null);
    try {
      await postJson(`/api/requests/${request.id}/${action}`, body);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const lanes = useLanes()?.length ?? 1;
  const choice = useAgentChoice();
  const model = request.model ? (request.modelName ?? modelName(request.model, choice)) : '';
  const waiting = request.state === 'queued' ? request.waiting : undefined;
  const when =
    request.state === 'sent'
      ? `sent ${time(request.sentAt)}`
      : request.finishedAt
        ? `${request.state} ${time(request.finishedAt)}`
        : `asked ${time(request.createdAt)}`;
  return (
    <li
      class="flex flex-col gap-1 rounded-md border border-border-subtle p-2 text-sm"
      data-request={request.id}
      data-state={request.state}
    >
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-semibold">
          #{request.id} {KIND_LABELS[request.kind]}
        </span>
        {showChange && request.change && (
          <Link href={`/changes/${encodeURIComponent(request.change)}`}>{request.change}</Link>
        )}
        {request.options.section && (
          <span class="text-text-muted">up to {request.options.section}</span>
        )}
        {model && <span class="text-text-muted">{model}</span>}
        <span class="rounded-sm border border-border px-1.5 text-xs">
          {STATE_LABELS[request.state]}
        </span>
        {request.state === 'paused' && request.pause && (
          <StateMark look={PAUSE_STATES[request.pause]} />
        )}
        <span class="text-text-muted" title={when}>
          {waiting ? waitingText(waiting, lanes, model) : when}
        </span>
        {request.state === 'taken' && (
          <span class="text-text-muted">Cancel does not stop the agent.</span>
        )}
        {request.state === 'paused' && <PausedLinks request={request} />}
        {['queued', 'taken'].includes(request.state) && (
          <span class="ml-auto flex gap-2">
            {place &&
              MOVES.map(({ to, icon, label }) => (
                <button
                  key={to}
                  type="button"
                  aria-label={`${label}: request #${request.id}`}
                  title={label}
                  disabled={busy || (to === 'down' ? place.last : place.first)}
                  onClick={() => void act('move', { to })}
                  class="rounded-md border border-border px-1 disabled:opacity-40"
                >
                  <Icon name={icon} size={14} />
                </button>
              ))}
            {/* A request that waits for another one, or for the agent, then starts by itself. */}
            {request.state === 'queued' && (!waiting || waiting.reason === 'no-agent') && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void act('resend')}
                class="rounded-md border border-accent bg-accent px-2 text-accent-contrast"
              >
                Send now
              </button>
            )}
            {waiting?.reason === 'model' && !waiting.running && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void act('start-lane')}
                class="rounded-md border border-accent bg-accent px-2 text-accent-contrast"
              >
                Start {model}
              </button>
            )}
            {waiting?.reason === 'lane-stopped' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void act('start-lane')}
                class="rounded-md border border-accent bg-accent px-2 text-accent-contrast"
              >
                Start session
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void act('cancel')}
              class="rounded-md border border-border px-2"
            >
              Cancel
            </button>
          </span>
        )}
      </div>
      <DelegatedLine request={request} />
      {request.text && <p class="whitespace-pre-wrap">{request.text}</p>}
      {request.state === 'paused' && <PausedRequest request={request} />}
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
    </li>
  );
}

/**
 * Who receives the requests: the lane's session, a connected terminal session or a waiting
 * agent; with none, how to start or connect one.
 */
export function AgentStatusLine({ inPanel = false }: { inPanel?: boolean }) {
  const agent = useApi<AgentStatus>('/api/agent');
  const project = useApi<ProjectResponse>('/api/project');
  const session = useSession();
  const otherLane = useLanes()?.some((lane) => isRunning(lane.session)) ?? false;
  const { chosen } = useLaneChoice();
  if (!agent.data) return null;
  const { connected, connectedAt, waiting } = agent.data;
  const other = connected
    ? `A terminal session for ${project.data?.name ?? 'this project'} is connected since ${time(connectedAt ?? undefined)}.`
    : waiting
      ? 'An agent is waiting for requests (stargaze request wait).'
      : null;
  if (isRunning(session) || other) {
    return (
      <div class="flex flex-wrap items-center gap-2 text-sm" aria-label="Agent status">
        <SessionStatus inPanel={inPanel} />
        {other && <span class="text-text-muted">{other}</span>}
      </div>
    );
  }
  if (otherLane) {
    return (
      <div class="flex flex-wrap items-center gap-2 text-sm" aria-label="Agent status">
        <span>No session is running in this lane.</span>
        <SessionStatus inPanel={inPanel} />
      </div>
    );
  }
  return (
    <div class="flex flex-wrap items-center gap-2 text-sm" aria-label="Agent status">
      <span>No agent connected: requests stay queued.</span>
      <SessionStatus inPanel={inPanel} />
      {/* Only Claude Code sessions have an inbox to connect (add-agent-choice D8). */}
      {chosen === 'claude' && (
        <>
          <span>Or, in your agent's session, type</span>
          <code class="rounded-sm border border-border-subtle px-1.5 font-mono">
            {CONNECT_LINE}
          </code>
          <CopyButton text={CONNECT_LINE} />
        </>
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      class="rounded-md border border-border px-2 py-0.5"
    >
      <span aria-live="polite">
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : 'Copy'}
      </span>
    </button>
  );
}

/** Kinds that mean nothing without the user's text. */
const NEEDS_TEXT: readonly RequestKind[] = ['explore', 'revise', 'other'];

const PLACEHOLDERS: Record<RequestKind, string> = {
  // A new change has its own popup (new-change-dialog.tsx).
  propose: '',
  explore: 'Ask a question or describe an idea to think through',
  revise: 'What should change in the plan?',
  implement: 'Anything the agent should know (optional)',
  verify: 'Anything to check in particular (optional)',
  archive: '',
  other: 'What should the agent do?',
  onboard: '',
};

/** The "New change" fields (add-project-onboarding D8), in the order of the request text. */
/** `example` is shown by the guided setup's first change step (add-guided-setup D3). */
export const PROPOSE_FIELDS = [
  {
    key: 'problem',
    label: 'Problem',
    required: true,
    hint: 'What is wrong or missing today, and for whom.',
    example: 'Customers queue at busy hours, and the bakery cannot tell how much to bake.',
  },
  {
    key: 'scope',
    label: 'Scope',
    required: true,
    hint: 'What this change delivers, for example: export a report as CSV from the report page.',
    example: "Order ahead for pickup: menu, cart, pickup slots and the staff's order list.",
  },
  {
    key: 'outOfScope',
    label: 'Out of scope',
    required: false,
    hint: 'What this change leaves for later.',
    example: 'Payment online and delivery.',
  },
  {
    key: 'constraints',
    label: 'Constraints',
    required: false,
    hint: 'Limits the plan must respect: compatibility, performance, deadlines.',
    example: 'Pickup slots every 15 minutes, at most 10 orders each.',
  },
] as const;

type ProposeAnswers = Partial<Record<(typeof PROPOSE_FIELDS)[number]['key'], string>>;

/** The propose request text: one `## <field>` heading per filled field, in form order. */
export function proposeText(answers: ProposeAnswers): string {
  return PROPOSE_FIELDS.filter((field) => answers[field.key]?.trim())
    .map((field) => `## ${field.label}\n${answers[field.key]!.trim()}`)
    .join('\n\n');
}

/** The confirmation after a request was created. */
export function SentStatus({ request }: { request: AgentRequest }) {
  return (
    <p role="status" class="text-sm">
      Request #{request.id} {request.state === 'sent' ? 'sent to the agent.' : 'queued.'}
      <SentWarning request={request} />
    </p>
  );
}

/** One request: optional section choice, the text and Send. */
export function RequestForm({
  kind,
  change = null,
  sections = [],
  tasks = [],
  onSent,
  continueAnyway,
  initialText = '',
  modelType,
  goesTo,
  note,
  extra,
  onClose,
}: {
  kind: RequestKind;
  change?: string | null;
  sections?: SectionProgress[];
  tasks?: Task[];
  onSent?: (request: AgentRequest) => void;
  /** Sent with the request when the user chose Continue anyway on a gate notice. */
  continueAnyway?: { reason?: string };
  /** What the text starts as. */
  initialText?: string;
  /** Start from this type of work's default model, whatever the kind. */
  modelType?: 'planning';
  /** The lane whose conversation gets it; no model is chosen then. */
  goesTo?: string;
  /** Said above the text. */
  note?: string;
  /** More fields of the request. */
  extra?: { discusses?: number; decides?: number };
  /** Adds a button that closes the form. */
  onClose?: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [section, setSection] = useState('');
  const [model, setModel] = useState<ModelChoice | null>();
  const [delegate, setDelegate] = useState<Delegation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<AgentRequest | null>(null);
  const named = sections.filter((item) => item.heading !== null);

  const refusal = useRefusal();
  const defaults = useApi<ModelDefaultsResponse>('/api/models/defaults').data;
  const typeDefault = modelType && (defaults?.[modelType] ?? null);
  const shownModel = model === undefined && modelType ? typeDefault : model;

  const send = async (replace?: number) => {
    if (NEEDS_TEXT.includes(kind) && !text.trim()) {
      setError('Write what you want the agent to do.');
      return;
    }
    setBusy(true);
    setError(null);
    refusal.clear();
    const delegated = kind === 'implement' ? delegateBody(delegate, tasks, section) : undefined;
    try {
      const request = await postJson<AgentRequest>('/api/requests', {
        kind,
        change,
        text,
        ...(delegated ? { delegate: delegated } : { model: goesTo ? undefined : shownModel }),
        ...extra,
        ...(kind === 'implement' && section ? { section } : {}),
        ...(continueAnyway ? { continueAnyway } : {}),
        ...(replace ? { replace } : {}),
      });
      setSent(request);
      setText('');
      setModel(undefined);
      setDelegate(null);
      onSent?.(request);
    } catch (caught) {
      if (!refusal.refused(caught, (id) => void send(id))) setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      class="flex flex-col gap-2 text-sm"
      aria-label={KIND_LABELS[kind]}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {kind === 'implement' && named.length > 0 && (
        <label class="flex flex-col gap-1">
          How far
          <select
            value={section}
            onChange={(event) => setSection(event.currentTarget.value)}
            class="rounded-md border border-border p-1"
          >
            <option value="">All remaining tasks</option>
            {named.map((item) => (
              <option key={item.heading} value={item.heading!}>
                Up to {item.heading}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'implement' && (
        <DelegationFields tasks={tasks} limit={section} value={delegate} onChange={setDelegate} />
      )}
      {note && <p class="text-warning">{note}</p>}
      <label class="flex flex-col gap-1">
        {NEEDS_TEXT.includes(kind) ? 'Your request' : 'Note for the agent'}
        <textarea
          rows={3}
          value={text}
          placeholder={PLACEHOLDERS[kind]}
          onInput={(event) => setText(event.currentTarget.value)}
          class="rounded-md border border-border p-2"
        />
      </label>
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          class="rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
        >
          Send to agent
        </button>
        {onClose && (
          <button type="button" class="rounded-md border border-border px-2 py-1" onClick={onClose}>
            Close
          </button>
        )}
        {goesTo ? (
          <span class="text-text-muted">Goes to {laneName(goesTo)}, which has the discussion.</span>
        ) : delegate ? (
          <span class="text-text-muted">A part waits until its lane is free.</span>
        ) : (
          <>
            <RequestModel kind={kind} value={shownModel} onChange={setModel} />
            <span class="text-text-muted">If the agent is busy, this waits until it is free.</span>
          </>
        )}
      </div>
      {refusal.notice}
      {sent && <SentStatus request={sent} />}
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
    </form>
  );
}
