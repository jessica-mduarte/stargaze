import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi, useSession } from '../api/hooks';
import { useAgentChoice } from './agent-choice';
import { isRunning, SessionStatus } from './session';
import { postJson } from '../api/post';
import type {
  AgentRequest,
  AgentStatus,
  ProjectResponse,
  RequestKind,
  RequestState,
  SectionProgress,
} from '../api/types';

/*
 * Requests to the agent: the list, the agent connection line and the request form. A request
 * is delivered into the user's connected Claude Code session, where it reads like typed text;
 * the agent's answer appears in that session, and its work shows in the change's files.
 */

/** What the user types into a Claude Code session to connect it. */
export const CONNECT_LINE = '! npx openspec-stargaze connect';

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
  done: 'Done',
  cancelled: 'Cancelled',
};

function time(iso: string | undefined): string {
  return iso ? new Date(iso).toLocaleString() : '';
}

/** The newest requests first. `limitFinished` keeps unfinished ones plus that many others. */
export function RequestList({
  requests,
  showChange = true,
  limitFinished,
}: {
  requests: AgentRequest[];
  showChange?: boolean;
  limitFinished?: number;
}) {
  const newest = [...requests].reverse();
  const open = newest.filter((request) => request.state === 'queued' || request.state === 'taken');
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
          <RequestItem key={request.id} request={request} showChange={showChange} />
        ))}
      </ul>
    </section>
  );
}

function RequestItem({ request, showChange }: { request: AgentRequest; showChange: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (action: 'cancel' | 'resend') => {
    setBusy(true);
    setError(null);
    try {
      await postJson(`/api/requests/${request.id}/${action}`, {});
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };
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
        <span class="rounded-sm border border-border px-1.5 text-xs">
          {STATE_LABELS[request.state]}
        </span>
        <span class="text-text-muted">{when}</span>
        {request.state === 'queued' && (
          <span class="ml-auto flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void act('resend')}
              class="rounded-md border border-border px-2"
            >
              Send now
            </button>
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
      {request.text && <p class="whitespace-pre-wrap">{request.text}</p>}
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
    </li>
  );
}

/**
 * Who receives the requests: the dashboard session, a connected terminal session or a
 * waiting agent; with none, how to start or connect one.
 */
export function AgentStatusLine({ inPanel = false }: { inPanel?: boolean }) {
  const agent = useApi<AgentStatus>('/api/agent');
  const project = useApi<ProjectResponse>('/api/project');
  const session = useSession();
  const { chosen } = useAgentChoice();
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
const NEEDS_TEXT: readonly RequestKind[] = ['propose', 'explore', 'revise', 'other'];

const PLACEHOLDERS: Record<RequestKind, string> = {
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

/** One request: optional section choice, the text and Send. */
export function RequestForm({
  kind,
  change = null,
  sections = [],
  onSent,
}: {
  kind: RequestKind;
  change?: string | null;
  sections?: SectionProgress[];
  onSent?: (request: AgentRequest) => void;
}) {
  const [text, setText] = useState('');
  const [answers, setAnswers] = useState<ProposeAnswers>({});
  const [section, setSection] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<AgentRequest | null>(null);
  const named = sections.filter((item) => item.heading !== null);

  const send = async () => {
    if (kind === 'propose') {
      const missing = PROPOSE_FIELDS.filter(
        (field) => field.required && !answers[field.key]?.trim(),
      );
      if (missing.length > 0) {
        setError(
          `Describe the ${missing.map((field) => field.label.toLowerCase()).join(' and the ')}.`,
        );
        return;
      }
    } else if (NEEDS_TEXT.includes(kind) && !text.trim()) {
      setError('Write what you want the agent to do.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const request = await postJson<AgentRequest>('/api/requests', {
        kind,
        change,
        text: kind === 'propose' ? proposeText(answers) : text,
        ...(kind === 'implement' && section ? { section } : {}),
      });
      setSent(request);
      setText('');
      setAnswers({});
      onSent?.(request);
    } catch (caught) {
      setError((caught as Error).message);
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
      {kind === 'propose' ? (
        PROPOSE_FIELDS.map((field) => (
          <label key={field.key} class="flex flex-col gap-1">
            {field.required ? field.label : `${field.label} (optional)`}
            <textarea
              rows={field.required ? 3 : 2}
              value={answers[field.key] ?? ''}
              placeholder={field.hint}
              onInput={(event) =>
                setAnswers({ ...answers, [field.key]: event.currentTarget.value })
              }
              class="rounded-md border border-border p-2"
            />
          </label>
        ))
      ) : (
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
      )}
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          class="rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
        >
          Send to agent
        </button>
        <span class="text-text-muted">
          If the agent is busy, it reads this between the steps of its current work.
        </span>
      </div>
      {sent && (
        <p role="status">
          Request #{sent.id} {sent.state === 'sent' ? 'sent to the agent.' : 'queued.'}
        </p>
      )}
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
    </form>
  );
}
