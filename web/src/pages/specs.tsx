import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import type { Spec, SpecsResponse } from '../api/types';
import { WarningList } from '../components/progress';

/** Every main spec with its purpose, requirement count and the active changes touching it. */
export function SpecsPage() {
  const specs = useApi<SpecsResponse>('/api/specs');
  if (!specs.data) {
    return specs.error ? (
      <p class="text-error">Could not load the specs: {specs.error}</p>
    ) : (
      <p class="text-text-muted">Loading…</p>
    );
  }
  const list = specs.data.specs;
  const requirements = list.reduce((sum, spec) => sum + spec.requirementCount, 0);

  return (
    <div class="flex flex-col gap-6">
      <div class="flex flex-wrap items-baseline gap-3">
        <h1 class="text-2xl font-semibold">Specs</h1>
        {list.length > 0 && (
          <span class="text-text-muted">
            {list.length} {list.length === 1 ? 'spec' : 'specs'}, {requirements}{' '}
            {requirements === 1 ? 'requirement' : 'requirements'}
          </span>
        )}
      </div>
      {list.length === 0 ? (
        <p class="text-text-muted">
          No main specs yet. Specs appear in <code class="font-mono">openspec/specs/</code> when a
          change with delta specs is archived.
        </p>
      ) : (
        <ul class="flex flex-col gap-2" aria-label="Main specs">
          {list.map((spec) => (
            <SpecRow key={spec.id} spec={spec} />
          ))}
        </ul>
      )}
    </div>
  );
}

function SpecRow({ spec }: { spec: Spec }) {
  return (
    <li class="flex flex-col gap-2 rounded-md border border-border p-3" data-spec={spec.id}>
      <div class="flex flex-wrap items-center gap-3">
        <Link
          href={`/specs/${spec.id.split('/').map(encodeURIComponent).join('/')}`}
          class="font-mono font-semibold"
          title={spec.path}
        >
          {spec.id}
        </Link>
        <span class="text-sm tabular-nums text-text-muted">
          {spec.requirementCount} {spec.requirementCount === 1 ? 'requirement' : 'requirements'}
        </span>
      </div>
      {spec.purpose && <p class="text-text-muted">{spec.purpose}</p>}
      {spec.changes.length > 0 && (
        <div class="flex flex-wrap items-center gap-2 text-sm">
          <span class="font-semibold">Changing in</span>
          <ul class="flex flex-wrap gap-2" aria-label="In-flight changes">
            {spec.changes.map((id) => (
              <li key={id}>
                <Link href={`/changes/${encodeURIComponent(id)}`} class="font-mono">
                  {id}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <WarningList warnings={spec.warnings} />
    </li>
  );
}
