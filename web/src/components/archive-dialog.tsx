import { useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import { useApi } from '../api/hooks';
import { postJson } from '../api/post';
import type {
  AgentRequest,
  ArchiveResult,
  Change,
  CliResponse,
  GateResult,
  GateSettingsResponse,
  ReviewState,
} from '../api/types';
import { Icon } from '../theme/icons';
import { GATE_TITLES, gateRefusal } from './gate-notice';
import { REVIEW_LABELS } from './review';

/*
 * Archiving from the dashboard: Stargaze runs `openspec archive <change> --yes` itself, with
 * no agent and no tokens. The confirmation sums up what will happen and lists the archive
 * gate's conditions. When the gate is enabled and closed, "Continue anyway" with an optional
 * reason replaces "Archive"; the server records the skip, then archives. When the CLI fails,
 * its own message is shown, and the user may hand the archive to the agent instead, which
 * does use tokens.
 */

export function ArchiveDialog({
  change,
  review,
  gate,
  onClose,
}: {
  change: Change;
  review: ReviewState;
  /** The archive gate of the change, as the server computed it. */
  gate: GateResult;
  onClose: () => void;
}) {
  const cli = useApi<CliResponse>('/api/cli');
  const settings = useApi<GateSettingsResponse>('/api/gates');
  const [, navigate] = useLocation();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ error: string; output: string } | null>(null);
  const [handedOver, setHandedOver] = useState<AgentRequest | null>(null);
  /** What the server said is missing when it refused (the page was out of date). */
  const [refusal, setRefusal] = useState<string[] | null>(null);

  const { completed, total } = change.progress;
  const openTasks = total - completed;
  const refusedFor = (pattern: RegExp) => refusal?.find((item) => pattern.test(item));
  // After a refusal (the page was out of date) the server's list decides what is met.
  const tasksMet = refusal ? !refusedFor(/task/i) : total > 0 && openTasks === 0;
  const approved = refusal ? !refusedFor(/plan/i) : review === 'approved';
  const gateEnabled = settings.data?.archive ?? true;
  const needsConsent = refusal !== null || (gateEnabled && !gate.open);
  const missing = refusal ?? gate.missing;
  const available = cli.data?.available ?? false;
  const command = `openspec archive ${change.id}`;

  const archive = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const trimmed = reason.trim();
      const result = await postJson<ArchiveResult>(
        `/api/changes/${encodeURIComponent(change.id)}/archive`,
        needsConsent ? { continueAnyway: trimmed ? { reason: trimmed } : {} } : {},
      );
      if (result.ok) {
        askSteeringFor(change.id, result.archivedAs);
        navigate(`/history/${encodeURIComponent(result.archivedAs)}`);
      } else setFailure({ error: result.error, output: result.output });
    } catch (caught) {
      const refused = gateRefusal(caught);
      if (refused?.gate === 'archive') setRefusal(refused.missing);
      else setFailure({ error: (caught as Error).message, output: '' });
    } finally {
      setBusy(false);
    }
  };

  const askAgent = async () => {
    setBusy(true);
    try {
      setHandedOver(
        await postJson<AgentRequest>('/api/requests', { kind: 'archive', change: change.id }),
      );
    } catch (caught) {
      setFailure({ error: (caught as Error).message, output: failure?.output ?? '' });
    } finally {
      setBusy(false);
    }
  };

  const condition = (met: boolean, metText: string, missingText: string) => (
    <li class="flex items-center gap-1.5" data-met={met}>
      <Icon name={met ? 'circle-check' : 'circle-x'} size={14} />
      <span class="sr-only">{met ? 'Met: ' : 'Missing: '}</span>
      {met ? metText : missingText}
    </li>
  );

  return (
    <section
      role="dialog"
      aria-labelledby="archive-heading"
      class="flex flex-col gap-3 rounded-md border border-border p-3 text-sm"
    >
      <h2 id="archive-heading" class="text-lg font-semibold">
        Archive {change.name}
      </h2>
      <p>
        Stargaze runs <code class="font-mono">{command}</code> for you. No agent is involved and no
        tokens are used.
      </p>
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt class="text-text-muted">Specs</dt>
        <dd>
          {change.deltas.length === 0 ? (
            'No spec changes'
          ) : (
            <ul aria-label="Spec updates">
              {change.deltas.map((delta) => (
                <li key={delta.id}>
                  {delta.id}: {deltaSummary(delta)}
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt class="text-text-muted">Tasks</dt>
        <dd>{total === 0 ? 'No tasks' : `${completed} of ${total} done`}</dd>
        <dt class="text-text-muted">Review</dt>
        <dd>{REVIEW_LABELS[review]}</dd>
      </dl>
      <div class="flex flex-col gap-1">
        <h3 class="font-semibold">
          {GATE_TITLES.archive}
          {!gateEnabled && <span class="font-normal text-text-muted"> (turned off)</span>}
        </h3>
        <ul aria-label="Archive conditions" class="flex flex-col gap-0.5">
          {condition(
            tasksMet,
            'All tasks are done',
            refusedFor(/task/i) ??
              (total === 0
                ? 'The change has no tasks'
                : `${openTasks} ${openTasks === 1 ? 'task is' : 'tasks are'} not done`),
          )}
          {condition(
            approved,
            'The plan is approved',
            missing.find((item) => /plan/i.test(item)) ?? 'The plan is not approved yet',
          )}
        </ul>
      </div>
      {needsConsent && (
        <label class="flex max-w-md flex-col gap-0.5 text-xs text-text-muted">
          Reason for continuing anyway (optional)
          <input
            type="text"
            value={reason}
            maxLength={1000}
            onInput={(event) => setReason(event.currentTarget.value)}
            class="rounded-sm border border-border-subtle bg-surface px-1.5 py-0.5 text-sm text-text"
          />
        </label>
      )}
      {cli.data && !available && (
        <p role="status" class="text-warning">
          The OpenSpec CLI was not found, so Stargaze cannot archive. Install it, or run{' '}
          <code class="font-mono">{command}</code> in a terminal.
        </p>
      )}
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !available || handedOver !== null}
          onClick={() => void archive()}
          class={
            needsConsent
              ? 'rounded-md border border-border px-3 py-1'
              : 'rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast'
          }
        >
          {busy ? 'Archiving…' : needsConsent ? 'Continue anyway' : 'Archive'}
        </button>
        <button type="button" onClick={onClose} class="rounded-md border border-border px-3 py-1">
          Cancel
        </button>
      </div>
      {failure && (
        <div role="alert" class="flex flex-col gap-2">
          <p class="text-warning">
            {change.id} was not archived. {failure.error}
          </p>
          {failure.output && (
            <pre class="overflow-x-auto rounded-md border border-border-subtle p-2 font-mono text-xs">
              {failure.output}
            </pre>
          )}
          {handedOver ? (
            <p role="status">
              Request #{handedOver.id}{' '}
              {handedOver.state === 'sent' ? 'sent to the agent.' : 'queued for the agent.'}
            </p>
          ) : (
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void askAgent()}
                class="rounded-md border border-border px-3 py-1"
              >
                Ask the agent to archive
              </button>
              <span class="text-text-muted">The agent's archive workflow uses model tokens.</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
function deltaSummary(delta: Change['deltas'][number]): string {
  const parts = [
    delta.added.length && `${delta.added.length} added`,
    delta.modified.length && `${delta.modified.length} changed`,
    delta.removed.length && `${delta.removed.length} removed`,
    delta.renamed.length && `${delta.renamed.length} renamed`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'no requirement changes';
}

/*
 * The steering question after an archive (add-practice-guidance D5). The dialog goes away with
 * the active change, so the question waits in session storage for the archived change's page.
 */

export const STEERING_QUESTION_KEY = 'stargaze.steeringQuestion';

interface PendingQuestion {
  change: string;
  archivedAs: string;
}

function askSteeringFor(change: string, archivedAs: string) {
  try {
    sessionStorage.setItem(STEERING_QUESTION_KEY, JSON.stringify({ change, archivedAs }));
  } catch {
    // No storage: the question is skipped, which loses nothing but a suggestion.
  }
}

function pendingQuestion(archivedAs: string): PendingQuestion | null {
  try {
    const pending = JSON.parse(
      sessionStorage.getItem(STEERING_QUESTION_KEY) ?? 'null',
    ) as PendingQuestion | null;
    return pending?.archivedAs === archivedAs ? pending : null;
  } catch {
    return null;
  }
}

/** The request Yes sends. The change is archived, so it names the archive folder. */
export function steeringRequest(change: string, archivedAs: string) {
  return {
    kind: 'other' as const,
    change: null,
    text:
      `Update openspec/config.yaml with the decisions of the archived change ${change} ` +
      `(openspec/changes/archive/${archivedAs}) that future changes must follow: add constraints ` +
      "to `context` or `rules`, keep it short, and do not copy the change's content.",
  };
}

export function SteeringQuestion({ archivedAs }: { archivedAs: string }) {
  const [pending, setPending] = useState(() => pendingQuestion(archivedAs));
  const [sent, setSent] = useState<AgentRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (sent) {
    return (
      <p role="status" class="text-sm">
        Sent to the agent as request #{sent.id}.
      </p>
    );
  }
  if (!pending) return null;
  const done = () => {
    sessionStorage.removeItem(STEERING_QUESTION_KEY);
    setPending(null);
  };
  const yes = async () => {
    setError(null);
    try {
      setSent(
        await postJson<AgentRequest>(
          '/api/requests',
          steeringRequest(pending.change, pending.archivedAs),
        ),
      );
      done();
    } catch (caught) {
      setError((caught as Error).message);
    }
  };
  return (
    <section
      aria-label="Steering question"
      class="flex flex-col gap-2 rounded-md border border-border px-3 py-2 text-sm"
    >
      <p>
        Archived. Did this change settle a decision future work must follow? If so, the agent can
        add it to the project's steering.
      </p>
      <div class="flex gap-2">
        <button
          type="button"
          onClick={() => void yes()}
          class="rounded-md border border-border px-3 py-1"
        >
          Yes
        </button>
        <button type="button" onClick={done} class="rounded-md border border-border px-3 py-1">
          No
        </button>
      </div>
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
    </section>
  );
}
