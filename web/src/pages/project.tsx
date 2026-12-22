import { useState } from 'preact/hooks';
import { useApi, useLive } from '../api/hooks';
import { postJson } from '../api/post';
import type { GateId, GateSettingsResponse } from '../api/types';
import { GATE_TITLES } from '../components/gate-notice';
import { WorkOrderSection } from '../components/work-order';

/*
 * The project's own settings: the two gates on Implement and Archive (add-workflow-phases)
 * and the work order of the active changes (add-work-order). Loaded on demand, so it stays out of the main bundle.
 */

const GATES: GateId[] = ['implement', 'archive'];

export function ProjectPage() {
  const settings = useApi<GateSettingsResponse>('/api/gates');
  const live = useLive();
  const [error, setError] = useState<string | null>(null);
  const current = settings.data;

  const toggle = async (gate: GateId, enabled: boolean) => {
    setError(null);
    try {
      await postJson<GateSettingsResponse>('/api/gates', { [gate]: enabled });
      // The server also announces the change; this just does not wait for it.
      live.refetch((path) => path === '/api/gates');
    } catch (caught) {
      setError((caught as Error).message);
    }
  };

  return (
    <div class="flex flex-col gap-6">
      <h1 class="text-2xl font-semibold">Project</h1>
      <section class="flex flex-col gap-3" aria-labelledby="gates-heading">
        <div>
          <h2 id="gates-heading" class="text-lg font-semibold">
            Gates
          </h2>
          <p class="text-sm text-text-muted">
            Saved in <code class="font-mono">openspec/.stargaze/gates.yaml</code>, shared with your
            team.
          </p>
        </div>
        {!current ? (
          <p class="text-text-muted">{settings.error ?? 'Loading…'}</p>
        ) : (
          <>
            {current.warning && (
              <p role="status" class="text-sm text-warning">
                {current.warning}
              </p>
            )}
            <ul class="flex flex-col gap-2">
              {GATES.map((gate) => (
                <li
                  key={gate}
                  class="flex items-start gap-3 rounded-md border border-border p-3"
                  data-gate={gate}
                >
                  <button
                    type="button"
                    role="switch"
                    aria-checked={current[gate]}
                    aria-labelledby={`gate-${gate}`}
                    onClick={() => void toggle(gate, !current[gate])}
                    class={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border px-0.5 ${
                      current[gate]
                        ? 'justify-end border-accent bg-accent'
                        : 'justify-start border-border bg-surface-muted'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      class={`h-3.5 w-3.5 rounded-full ${current[gate] ? 'bg-accent-contrast' : 'bg-text-muted'}`}
                    />
                  </button>
                  <div class="flex flex-col">
                    <span id={`gate-${gate}`} class="font-semibold">
                      {GATE_TITLES[gate]}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {error && (
          <p role="alert" class="text-sm text-warning">
            {error}
          </p>
        )}
      </section>
      <WorkOrderSection />
    </div>
  );
}
