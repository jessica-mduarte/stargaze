import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import { PostError } from '../api/post';
import type {
  ArtifactStatus,
  CreatedRequest,
  GateId,
  GateResult,
  GateSettingsResponse,
  Progress,
} from '../api/types';
import { Icon } from '../theme/icons';
import { encodePath } from './documents';
import { reviewHref } from './review';

/*
 * The notice a closed gate shows under the button that opened it: what is missing, a link
 * that fixes the first missing item, and Continue anyway with an optional reason. It keeps
 * only the reason text: the caller decides what continuing does and records nothing itself.
 */

export const GATE_TITLES: Record<GateId, string> = {
  implement: 'Implement waits for an approved plan',
  archive: 'Archive waits for all tasks done and an approved plan',
};

export interface GateFix {
  label: string;
  href: string;
}

/**
 * The link that fixes a gate's first missing item: the tasks while some are open (archive),
 * else the plan's first document, where it is reviewed.
 */
export function gateFix(
  gate: GateId,
  change: { id: string; artifacts: ArtifactStatus[]; progress: Progress },
): GateFix {
  const { completed, total } = change.progress;
  const tasks = change.artifacts.find((artifact) => artifact.id === 'tasks');
  if (gate === 'archive' && (total === 0 || completed < total) && tasks) {
    return {
      label: 'Open the tasks',
      href: `/changes/${encodeURIComponent(change.id)}/docs/${encodePath(tasks.generates)}`,
    };
  }
  return { label: 'Open the plan', href: reviewHref(change) };
}

/** What Continue anyway adds to the gated action's request body. */
export type Consent = { reason?: string };

/** The gate and missing items of a server refusal (409), or null for any other error. */
export function gateRefusal(error: unknown): { gate: GateId; missing: string[] } | null {
  if (!(error instanceof PostError) || error.status !== 409) return null;
  const { gate, missing } = error.body;
  if ((gate !== 'implement' && gate !== 'archive') || !Array.isArray(missing)) return null;
  return { gate, missing: missing.filter((item): item is string => typeof item === 'string') };
}

/**
 * A gate around one action. `guard(run)` runs the action at once when the gate is open or
 * disabled for the project; otherwise it shows the notice, and Continue anyway runs it with
 * the consent. `refused(error, run)` shows the notice for a server refusal (a stale page).
 * Render `notice` under the button.
 */
export function useGate(gate: GateId, result: GateResult | undefined, fix?: GateFix) {
  const settings = useApi<GateSettingsResponse>('/api/gates');
  const [pending, setPending] = useState<{
    missing: string[];
    run: (consent: Consent) => void;
  } | null>(null);
  const enabled = settings.data?.[gate] ?? true;

  const guard = (run: (consent?: Consent) => void) => {
    if (enabled && result && !result.open) setPending({ missing: result.missing, run });
    else {
      setPending(null);
      run(undefined);
    }
  };
  const refused = (error: unknown, run: (consent: Consent) => void): boolean => {
    const refusal = gateRefusal(error);
    if (!refusal || refusal.gate !== gate) return false;
    setPending({ missing: refusal.missing, run });
    return true;
  };
  const notice = pending && (
    <GateNotice
      gate={gate}
      missing={pending.missing}
      fix={fix}
      onClose={() => setPending(null)}
      onContinue={(reason) => {
        setPending(null);
        pending.run(reason ? { reason } : {});
      }}
    />
  );
  return { guard, refused, notice, open: pending !== null };
}

/** The frame of a refusal under a button: a warning icon, what is refused, and Close. */
function Notice({
  title,
  details,
  onClose,
  children,
}: {
  title: string;
  details?: ComponentChildren;
  onClose: () => void;
  children?: ComponentChildren;
}) {
  return (
    <section
      role="region"
      aria-label={title}
      class="flex flex-col gap-2 rounded-md border border-border-subtle bg-surface-muted px-3 py-2 text-sm"
    >
      <div class="flex items-start gap-2">
        <span class="text-warning">
          <Icon name="triangle-alert" size={16} />
        </span>
        <div class="flex flex-1 flex-col gap-1">
          <strong class="font-semibold">{title}</strong>
          {details}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          class="rounded-sm text-text-muted hover:text-text"
        >
          <Icon name="x" size={16} />
        </button>
      </div>
      {children}
    </section>
  );
}

function Missing({ items }: { items: string[] }) {
  return (
    <ul class="flex flex-col">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

const secondary = 'self-start rounded-sm border border-border px-2 py-0.5 text-xs';

/** After a planning request was sent: what its change still waits for, or nothing. */
export function SentWarning({ request: { warnings } }: { request: CreatedRequest }) {
  if (!warnings?.length) return null;
  return <span class="text-warning">{` Before Implement: ${warnings.join('; ')}.`}</span>;
}

/**
 * The server's refusals of an implement request that have no Continue anyway: a second request
 * for the change, and dependencies that are not archived. `refused(error, replace)` shows it
 * and returns true, or returns false for any other error; `replace` sends the request again in
 * place of the queued one. Render `notice` under the button.
 */
export function useRefusal() {
  const [pending, setPending] = useState<{ error: PostError; replace: (id: number) => void }>();
  const clear = () => setPending(undefined);
  const refused = (error: unknown, replace: (id: number) => void): boolean => {
    if (!(error instanceof PostError)) return false;
    const { existing, gate } = error.body;
    if (typeof existing !== 'number' && gate !== 'dependencies') return false;
    setPending({ error, replace });
    return true;
  };
  const missing = pending?.error.body.missing;
  const notice = pending && Array.isArray(missing) && (
    <Notice
      title="Implement waits for what it depends on"
      onClose={clear}
      details={<Missing items={missing.map(String)} />}
    >
      <Link href="/project" class={secondary}>
        Open the work order
      </Link>
    </Notice>
  );
  const duplicate = pending && !missing && (
    <Notice title={pending.error.message} onClose={clear}>
      {pending.error.body.replaceable === true && (
        <button
          type="button"
          class={secondary}
          onClick={() => {
            clear();
            pending.replace(pending.error.body.existing as number);
          }}
        >
          Cancel the queued request and send this one
        </button>
      )}
    </Notice>
  );
  return { refused, notice: notice || duplicate, clear };
}

export function GateNotice({
  gate,
  missing,
  fix,
  onContinue,
  onClose,
}: {
  gate: GateId;
  missing: string[];
  /** Fixes the first missing item; none when nothing on the page can. */
  fix?: GateFix;
  /** Carries out the original action; the reason is undefined when left empty. */
  onContinue: (reason: string | undefined) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const id = `gate-reason-${gate}`;
  return (
    <Notice title={GATE_TITLES[gate]} onClose={onClose} details={<Missing items={missing} />}>
      <div class="flex flex-wrap items-end gap-2">
        {fix && (
          <Link
            href={fix.href}
            class="rounded-sm bg-accent px-2 py-0.5 text-xs font-semibold text-accent-contrast"
          >
            {fix.label}
          </Link>
        )}
        <label for={id} class="flex min-w-48 flex-1 flex-col gap-0.5 text-xs text-text-muted">
          Reason (optional)
          <input
            id={id}
            type="text"
            value={reason}
            maxLength={1000}
            onInput={(event) => setReason((event.target as HTMLInputElement).value)}
            class="rounded-sm border border-border-subtle bg-surface px-1.5 py-0.5 text-sm text-text"
          />
        </label>
        <button
          type="button"
          onClick={() => onContinue(reason.trim() || undefined)}
          class="rounded-sm border border-border px-2 py-0.5 text-xs"
        >
          Continue anyway
        </button>
      </div>
    </Notice>
  );
}
