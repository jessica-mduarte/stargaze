import { useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import { useApi } from '../api/hooks';
import { postJson } from '../api/post';
import type { AgentRequest, ArchiveResult, Change, CliResponse, ReviewState } from '../api/types';
import { REVIEW_LABELS } from './review';

/*
 * Archiving from the dashboard: Stargaze runs `openspec archive <change> --yes` itself, with
 * no agent and no tokens. The confirmation sums up what will happen; unfinished work needs
 * "Archive anyway". When the CLI fails, its own message is shown, and the user may hand the
 * archive to the agent instead, which does use tokens.
 */

const UNSETTLED_REVIEWS: readonly ReviewState[] = ['pending', 'stale', 'changes-requested'];

export function ArchiveDialog({
  change,
  review,
  onClose,
}: {
  change: Change;
  review: ReviewState;
  onClose: () => void;
}) {
  const cli = useApi<CliResponse>('/api/cli');
  const [, navigate] = useLocation();
  const [anyway, setAnyway] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ error: string; output: string } | null>(null);
  const [handedOver, setHandedOver] = useState<AgentRequest | null>(null);

  const { completed, total } = change.progress;
  const openTasks = total - completed;
  const unsettledReview = UNSETTLED_REVIEWS.includes(review);
  const unfinished = openTasks > 0 || unsettledReview;
  const available = cli.data?.available ?? false;
  const command = `openspec archive ${change.id}`;

  const archive = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const result = await postJson<ArchiveResult>(
        `/api/changes/${encodeURIComponent(change.id)}/archive`,
        {},
      );
      if (result.ok) {
        askSteeringFor(change.id, result.archivedAs);
        navigate(`/history/${encodeURIComponent(result.archivedAs)}`);
      } else setFailure({ error: result.error, output: result.output });
    } catch (caught) {
      setFailure({ error: (caught as Error).message, output: '' });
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
        <dd>
          {total === 0 ? 'No tasks' : `${completed} of ${total} done`}
          {openTasks > 0 && ` (${openTasks} not done)`}
        </dd>
        <dt class="text-text-muted">Review</dt>
        <dd>{REVIEW_LABELS[review]}</dd>
      </dl>
      {unfinished && (
        <label class="flex items-center gap-2">
          <input
            type="checkbox"
            checked={anyway}
            onChange={(event) => setAnyway(event.currentTarget.checked)}
          />
          {openTasks > 0
            ? `${openTasks} ${openTasks === 1 ? 'task is' : 'tasks are'} not done`
            : 'The review is not settled'}
          {openTasks > 0 && unsettledReview && ' and the review is not settled'}. Archive anyway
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
          disabled={busy || !available || (unfinished && !anyway) || handedOver !== null}
          onClick={() => void archive()}
          class="rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
        >
          {busy ? 'Archiving…' : 'Archive'}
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
