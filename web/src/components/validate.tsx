import { useState } from 'preact/hooks';
import { useApi } from '../api/hooks';
import { postJson } from '../api/post';
import type { AgentRequest, FailedItem, ValidateResult } from '../api/types';
import type { JSX } from 'preact';
import { INSTALL_LINE } from '../pages/setup';
import { Icon } from '../theme/icons';
import { SentWarning } from './gate-notice';

/*
 * Strict validation on demand (add-practice-guidance D2): the user's own
 * `openspec validate --all --strict`, with no tokens, and a fix button per failing item.
 */

/** The request that asks the agent to fix one failing item. */
export function fixRequest(item: FailedItem) {
  const issues = item.issues.map((issue) => `- ${issue.level} ${issue.path}: ${issue.message}`);
  return item.type === 'change'
    ? {
        kind: 'revise' as const,
        change: item.id,
        text: ['Fix these `openspec validate --strict` issues:', ...issues].join('\n'),
      }
    : {
        kind: 'other' as const,
        change: null,
        text: [
          `Fix these \`openspec validate --strict\` issues in the spec ${item.id} (openspec/specs/${item.id}/spec.md):`,
          ...issues,
        ].join('\n'),
      };
}

/**
 * Strict validation in two parts, so a page can place the button apart from its result:
 * `button` is null while the CLI check is loading or the CLI is missing; `result` holds the
 * running state, the outcome, or the install line when the CLI is missing.
 */
export function useValidation(): { button: JSX.Element | null; result: JSX.Element | null } {
  const cli = useApi<{ available: boolean }>('/api/cli');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ValidateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!cli.data) return { button: null, result: null };

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setResult(await postJson<ValidateResult>('/api/validate', {}));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const button = cli.data.available ? (
    <button
      type="button"
      disabled={running}
      onClick={() => void run()}
      title="Runs openspec validate --all --strict, with no tokens."
      class="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1"
    >
      <Icon name="badge-check" size={14} />
      Validate
    </button>
  ) : null;

  const outcome = (
    <section aria-label="Validation" class="flex flex-col gap-2 text-sm">
      {!cli.data.available && (
        <p class="text-text-muted">
          Install the OpenSpec CLI to validate the project:{' '}
          <code class="font-mono">{INSTALL_LINE}</code>
        </p>
      )}
      {running && <p class="text-text-muted">Validating…</p>}
      {error && (
        <p role="alert" class="flex items-center gap-1 text-error">
          <Icon name="circle-x" size={14} />
          {error}
        </p>
      )}
      {result && !result.ok && (
        <div role="alert" class="flex flex-col gap-1">
          <p class="flex items-center gap-1 text-error">
            <Icon name="circle-x" size={14} />
            Validation failed to run: {result.error}
          </p>
          {result.output && (
            <pre class="overflow-x-auto whitespace-pre-wrap font-mono text-xs">{result.output}</pre>
          )}
        </div>
      )}
      {result?.ok &&
        (result.failed.length === 0 ? (
          <p role="status" class="flex items-center gap-1">
            <Icon name="badge-check" size={14} />
            All {result.checked} {result.checked === 1 ? 'item is' : 'items are'} valid.
          </p>
        ) : (
          <>
            <p role="status" class="flex items-center gap-1 text-error">
              <Icon name="circle-x" size={14} />
              {result.failed.length} of {result.checked} items fail strict validation.
            </p>
            <ul class="flex flex-col gap-2">
              {result.failed.map((item) => (
                <FailedItemView key={`${item.type}:${item.id}`} item={item} />
              ))}
            </ul>
          </>
        ))}
    </section>
  );
  const empty = cli.data.available && !running && !error && !result;
  return { button, result: empty ? null : outcome };
}

/** The Validate button with its result below it. */
export function ValidateProject() {
  const { button, result } = useValidation();
  if (!button && !result) return null;
  return (
    <div class="flex flex-col gap-2">
      {button && <div>{button}</div>}
      {result}
    </div>
  );
}

function FailedItemView({ item }: { item: FailedItem }) {
  const [sent, setSent] = useState<AgentRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setError(null);
    try {
      setSent(await postJson<AgentRequest>('/api/requests', fixRequest(item)));
    } catch (failure) {
      setError((failure as Error).message);
    }
  };
  return (
    <li class="flex flex-col gap-1 rounded-md border border-border-subtle px-3 py-2">
      <p class="font-semibold">
        {item.type === 'change' ? 'Change' : 'Spec'} <span class="font-mono">{item.id}</span>
      </p>
      <ul class="list-disc pl-5">
        {item.issues.map((issue, index) => (
          <li key={index}>
            <span class="text-error">{issue.level}</span> {issue.path}: {issue.message}
          </li>
        ))}
      </ul>
      {sent ? (
        <p>
          Sent to the agent as request #{sent.id}.
          <SentWarning request={sent} />
        </p>
      ) : (
        <button
          type="button"
          onClick={() => void send()}
          class="self-start rounded-md border border-border px-2 py-0.5"
        >
          Ask the agent to fix it
        </button>
      )}
      {error && <p class="text-error">{error}</p>}
    </li>
  );
}
