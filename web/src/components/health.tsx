import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import { postJson } from '../api/post';
import type { AgentRequest, HealthProblem, ProjectHealthResponse } from '../api/types';

/*
 * Project health on the home page (add-practice-guidance): practice problems found in the
 * project, each with why it matters and one fix. Hidden when there is nothing to fix.
 */

/** Problems shown before "Show all". */
export const HEALTH_VISIBLE = 5;

export function HealthList() {
  const health = useApi<ProjectHealthResponse>('/api/project-health');
  const [all, setAll] = useState(false);
  const problems = health.data?.problems ?? [];
  if (problems.length === 0) return null;
  // Grouped by check, in the server's order of checks.
  const order = [...new Set(problems.map((problem) => problem.check))];
  const sorted = order.flatMap((check) => problems.filter((problem) => problem.check === check));
  const shown = all ? sorted : sorted.slice(0, HEALTH_VISIBLE);
  return (
    <section aria-label="Project health" class="flex flex-col gap-2">
      <h2 class="text-lg font-semibold">
        Project health: {problems.length === 1 ? '1 thing' : `${problems.length} things`} to look at
      </h2>
      <ul class="flex flex-col gap-2">
        {shown.map((problem) => (
          <HealthItem key={problem.id} problem={problem} />
        ))}
      </ul>
      {sorted.length > HEALTH_VISIBLE && (
        <button type="button" class="self-start text-sm text-accent" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${sorted.length}`}
        </button>
      )}
    </section>
  );
}

function HealthItem({ problem }: { problem: HealthProblem }) {
  const [sent, setSent] = useState<AgentRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { fix } = problem;
  const send = async () => {
    if (fix.type !== 'request') return;
    setBusy(true);
    setError(null);
    try {
      setSent(await postJson<AgentRequest>('/api/requests', fix.request));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li class="flex flex-col gap-1 rounded-md border border-border-subtle px-3 py-2 text-sm">
      <p class="font-semibold">{problem.message}</p>
      <p class="text-text-muted">{problem.why}</p>
      {fix.type === 'link' ? (
        <Link href={fix.href} class="self-start text-accent">
          {fix.label}
        </Link>
      ) : sent ? (
        <p role="status">Sent to the agent as request #{sent.id}.</p>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void send()}
          class="self-start rounded-md border border-border px-2 py-0.5"
        >
          {fix.label}
        </button>
      )}
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
    </li>
  );
}
