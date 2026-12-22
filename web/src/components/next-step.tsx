import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { postJson } from '../api/post';
import type {
  AgentRequest,
  ArtifactStatus,
  ChangeStatus,
  Phase,
  Progress,
  ReviewState,
  SpecImpact,
} from '../api/types';
import { gateFix, SentWarning, useGate, useRefusal, type Consent } from './gate-notice';
import { impactSize } from './impact';
import { reviewHref } from './review';

/*
 * The next step in the OpenSpec cycle for an active change, from its phase. A suggestion:
 * no action is ever disabled by it; Implement goes through the implement gate.
 */

export type StepAction =
  | { type: 'request'; label: string; kind: 'revise' | 'implement' | 'verify'; text: string }
  | { type: 'link'; label: string; href: string }
  | { type: 'archive'; label: string };

export interface NextStep {
  label: string;
  actions: StepAction[];
}

interface StepInput {
  id: string;
  artifacts: ArtifactStatus[];
  progress: Progress;
  phase: Phase;
  review: ReviewState;
}

/** The next step follows from the phase (add-workflow-phases, practice-guidance delta). */
export function nextStep(change: StepInput): NextStep {
  switch (change.phase) {
    case 'planning': {
      if (change.review === 'changes-requested') {
        return {
          label: 'Revise the plan with the review comments',
          actions: [
            {
              type: 'request',
              label: 'Ask the agent to revise',
              kind: 'revise',
              text: 'Revise the plan to address the comments of the latest review.',
            },
          ],
        };
      }
      const missing = change.artifacts
        .filter((artifact) => artifact.status !== 'done' && artifact.status !== 'skipped')
        .map((artifact) => artifact.id);
      // An unknown schema has no artifact status: the tasks are what is missing.
      const names = missing.length > 0 ? missing.join(', ') : 'tasks';
      return {
        label: `Finish the plan: ${names} still to write`,
        actions: [
          {
            type: 'request',
            label: 'Ask the agent to finish it',
            kind: 'revise',
            text: `Write the missing planning artifacts: ${names}.`,
          },
        ],
      };
    }
    case 'in-review':
      return {
        label: 'Review the plan before implementing',
        actions: [{ type: 'link', label: 'Open the plan', href: reviewHref(change) }],
      };
    case 'approved':
    case 'applying':
      return {
        label: change.phase === 'approved' ? 'Implement the plan' : 'Implement the remaining tasks',
        actions: [{ type: 'request', label: 'Implement', kind: 'implement', text: '' }],
      };
    case 'ready-to-archive':
      return {
        label: 'Verify, then archive',
        actions: [
          { type: 'request', label: 'Verify', kind: 'verify', text: '' },
          { type: 'archive', label: 'Archive' },
        ],
      };
  }
}

/**
 * One line with the next step and its buttons. Implement goes through the implement gate.
 * `onArchive` opens the archive dialog (change page); without it Archive links to the change.
 */
export function NextStepLine({
  change,
  onArchive,
}: {
  change: StepInput & { gates: ChangeStatus['gates'] };
  onArchive?: () => void;
}) {
  const step = nextStep(change);
  const [sent, setSent] = useState<AgentRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gate = useGate('implement', change.gates.implement, gateFix('implement', change));
  const refusal = useRefusal();
  const send = async (
    action: Extract<StepAction, { type: 'request' }>,
    extra: { continueAnyway?: Consent; replace?: number } = {},
  ): Promise<void> => {
    setError(null);
    refusal.clear();
    try {
      setSent(
        await postJson<AgentRequest>('/api/requests', {
          kind: action.kind,
          change: change.id,
          text: action.text,
          ...extra,
        }),
      );
    } catch (failure) {
      if (
        !refusal.refused(failure, (replace) => void send(action, { ...extra, replace })) &&
        !gate.refused(failure, (continueAnyway) => void send(action, { ...extra, continueAnyway }))
      ) {
        setError((failure as Error).message);
      }
    }
  };
  const click = (action: Extract<StepAction, { type: 'request' }>) => {
    if (action.kind === 'implement')
      gate.guard(
        (continueAnyway) => void send(action, continueAnyway ? { continueAnyway } : undefined),
      );
    else void send(action);
  };
  const changePage = `/changes/${encodeURIComponent(change.id)}`;
  const button = 'rounded-sm border border-border px-1.5 text-xs';
  return (
    <div class="flex flex-col gap-2">
      <p
        class="flex flex-wrap items-center gap-2 text-sm"
        aria-label={`Next step for ${change.id}`}
      >
        <span class="text-text-muted">Next:</span>
        <span>{step.label}</span>
        {sent ? (
          <span role="status">
            Sent as request #{sent.id}.<SentWarning request={sent} />
          </span>
        ) : (
          step.actions.map((action) =>
            action.type === 'request' ? (
              <button key={action.label} type="button" class={button} onClick={() => click(action)}>
                {action.label}
              </button>
            ) : action.type === 'link' ? (
              <Link key={action.label} href={action.href} class={button}>
                {action.label}
              </Link>
            ) : onArchive ? (
              <button key={action.label} type="button" class={button} onClick={onArchive}>
                {action.label}
              </button>
            ) : (
              <Link key={action.label} href={changePage} class={button}>
                {action.label}
              </Link>
            ),
          )
        )}
        {error && <span class="text-error">{error}</span>}
      </p>
      {gate.notice}
      {refusal.notice}
    </div>
  );
}
/** More tasks than this make a change large (add-practice-guidance D4). */
export const SPLIT_TASKS = 25;
export const SPLIT_TEXT =
  'Suggest how to split this change into smaller changes that can be archived separately.';

export function needsSplit(change: { impact: SpecImpact; progress: Progress }): boolean {
  return impactSize(change.impact) === 'large' || change.progress.total > SPLIT_TASKS;
}

/** A hint that focused changes are easier to review; it never blocks an action. */
export function SplitHint({
  change,
}: {
  change: { id: string; impact: SpecImpact; progress: Progress };
}) {
  const [sent, setSent] = useState<AgentRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!needsSplit(change)) return null;
  const send = async () => {
    setError(null);
    try {
      setSent(
        await postJson<AgentRequest>('/api/requests', {
          kind: 'explore',
          change: change.id,
          text: SPLIT_TEXT,
        }),
      );
    } catch (failure) {
      setError((failure as Error).message);
    }
  };
  return (
    <aside
      aria-label="Split hint"
      class="flex flex-wrap items-center gap-2 rounded-md border border-border-subtle px-3 py-2 text-sm"
    >
      <span>This is a large change. Focused changes are easier to review and archive.</span>
      {sent ? (
        <span role="status">
          Sent as request #{sent.id}.<SentWarning request={sent} />
        </span>
      ) : (
        <button
          type="button"
          onClick={() => void send()}
          class="rounded-sm border border-border px-1.5 text-xs"
        >
          Ask how to split it
        </button>
      )}
      {error && <span class="text-error">{error}</span>}
    </aside>
  );
}
