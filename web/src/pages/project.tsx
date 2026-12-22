import { useState } from 'preact/hooks';
import { useApi, useLive } from '../api/hooks';
import { postJson } from '../api/post';
import type {
  GateId,
  GateSettingsResponse,
  ModelChoice,
  ModelDefaultsResponse,
} from '../api/types';
import { GATE_TITLES } from '../components/gate-notice';
import { ModelOrAny } from '../components/request-model';
import { WorkOrderSection } from '../components/work-order';

/*
 * The project's own settings: the two gates on Implement and Archive (add-workflow-phases),
 * the default model for each type of work (add-request-models) and the work order of the active changes (add-work-order). Loaded on demand, so it stays out of the main bundle.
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
      <ModelsSection />
      <WorkOrderSection />
    </div>
  );
}

const WORK = [
  { type: 'planning', title: 'Writes the specs', requests: 'New change and Revise plan' },
  { type: 'coding', title: 'Writes the code', requests: 'Implement' },
] as const;

function ModelsSection() {
  const defaults = useApi<ModelDefaultsResponse>('/api/models/defaults');
  const live = useLive();
  const [error, setError] = useState<string | null>(null);
  const current = defaults.data;

  const choose = async (type: 'planning' | 'coding', choice: ModelChoice | null) => {
    setError(null);
    try {
      await postJson<ModelDefaultsResponse>('/api/models/defaults', { [type]: choice });
      live.refetch((path) => path === '/api/models/defaults');
    } catch (caught) {
      setError((caught as Error).message);
    }
  };

  return (
    <section class="flex flex-col gap-3" aria-labelledby="models-heading">
      <div>
        <h2 id="models-heading" class="text-lg font-semibold">
          Models
        </h2>
        <p class="text-sm text-text-muted">
          Saved in <code class="font-mono">openspec/.stargaze/models.yaml</code>, shared with your
          team. You can choose another model for each request.
        </p>
      </div>
      {!current ? (
        <p class="text-text-muted">{defaults.error ?? 'Loading…'}</p>
      ) : (
        <>
          {current.problem && (
            <p role="status" class="text-sm text-warning">
              {current.problem}. No default model applies until the file is fixed.
            </p>
          )}
          <ul class="flex flex-col gap-2">
            {WORK.map(({ type, title, requests }) => (
              <li
                key={type}
                class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                data-work={type}
              >
                <div class="flex flex-col">
                  <span id={`work-${type}`} class="font-semibold">
                    {title}
                  </span>
                  <span class="text-sm text-text-muted">{requests}</span>
                </div>
                <span role="group" aria-labelledby={`work-${type}`} class="w-60 text-sm">
                  <ModelOrAny
                    value={current[type] ?? null}
                    onChange={(choice) => void choose(type, choice)}
                  />
                </span>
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
  );
}
