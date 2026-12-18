import { useState } from 'preact/hooks';
import { useApi } from '../api/hooks';
import { postJson } from '../api/post';
import type { AgentRequest, FailedItem, ValidateResult } from '../api/types';
import { INSTALL_LINE } from '../pages/setup';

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

export function ValidateProject() {
  const cli = useApi<{ available: boolean }>('/api/cli');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ValidateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!cli.data) return null;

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

  return (
    <section aria-label="Validation" class="flex flex-col gap-2 text-sm">
      {cli.data.available ? (
        <div class="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={running}
            onClick={() => void run()}
            class="rounded-md border border-border px-3 py-1"
          >
            Validate
          </button>
          <span class="text-text-muted">
            {running ? 'Validating…' : 'Runs openspec validate --all --strict, with no tokens.'}
          </span>
        </div>
      ) : (
        <p class="text-text-muted">
          Install the OpenSpec CLI to validate the project:{' '}
          <code class="font-mono">{INSTALL_LINE}</code>
        </p>
      )}
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
      {result && !result.ok && (
        <div role="alert" class="flex flex-col gap-1">
          <p class="text-warning">Validation failed to run: {result.error}</p>
          {result.output && (
            <pre class="overflow-x-auto whitespace-pre-wrap font-mono text-xs">{result.output}</pre>
          )}
        </div>
      )}
      {result?.ok &&
        (result.failed.length === 0 ? (
          <p role="status">
            All {result.checked} {result.checked === 1 ? 'item is' : 'items are'} valid.
          </p>
        ) : (
          <>
            <p role="status">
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
        {item.type === 'change' ? 'Change' : 'Spec'} {item.id}
      </p>
      <ul class="list-disc pl-5">
        {item.issues.map((issue, index) => (
          <li key={index}>
            <span class="text-warning">{issue.level}</span> {issue.path}: {issue.message}
          </li>
        ))}
      </ul>
      {sent ? (
        <p>Sent to the agent as request #{sent.id}.</p>
      ) : (
        <button
          type="button"
          onClick={() => void send()}
          class="self-start rounded-md border border-border px-2 py-0.5"
        >
          Ask the agent to fix it
        </button>
      )}
      {error && <p class="text-warning">{error}</p>}
    </li>
  );
}
