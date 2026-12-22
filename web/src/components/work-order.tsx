import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import { postJson } from '../api/post';
import type { WorkOrderResponse } from '../api/types';
import { Icon } from '../theme/icons';
import { DependencyPicker } from './dependency-picker';

/*
 * The Work order section of the Project page (add-work-order): the active changes in the order
 * to work on them, each with the changes it depends on. Every click saves at once. Loaded with
 * the Project page, so it stays out of the main bundle.
 */

type OrderedChange = WorkOrderResponse['changes'][number];
type Save = { change: string } & ({ move: 'up' | 'down' } | { dependsOn: string[] });

const STATES = { archived: 'archived', active: 'not archived', unknown: 'unknown' };

export function WorkOrderSection() {
  const loaded = useApi<WorkOrderResponse>('/api/priorities');
  // The answer to the last save, shown until the page loads the order again.
  const [saved, setSaved] = useState<WorkOrderResponse>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setSaved(undefined), [loaded.data]);
  const order = saved ?? loaded.data;

  const save = async (body: Save) => {
    if (busy || !order) return;
    setBusy(true);
    setError(null);
    try {
      setSaved(
        await postJson<WorkOrderResponse>('/api/priorities', { ...body, version: order.version }),
      );
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="flex flex-col gap-3" aria-labelledby="work-order-heading">
      <div>
        <h2 id="work-order-heading" class="text-lg font-semibold">
          Work order
        </h2>
        <p class="text-sm text-text-muted">
          The order to work on the active changes. Implement waits until everything a change depends
          on is archived. Saved in <code class="font-mono">openspec/.stargaze/priorities.yaml</code>
          , shared with your team.
        </p>
      </div>
      {!order ? (
        <p class="text-text-muted">{loaded.error ?? 'Loading…'}</p>
      ) : (
        <>
          {order.problem && (
            <p role="status" class="text-sm text-warning">
              {order.problem}. Until the file is fixed, Implement is refused and nothing can be
              saved here.
            </p>
          )}
          {order.changes.length === 0 && <p class="text-text-muted">No active changes.</p>}
          <ol class="flex flex-col gap-2" aria-label="Work order">
            {order.changes.map((change, index) => (
              <Row
                key={change.name}
                change={change}
                index={index}
                last={index === order.changes.length - 1}
                names={order.names}
                active={order.changes.map((item) => item.name)}
                readOnly={order.problem !== undefined}
                save={(body) => void save(body)}
              />
            ))}
          </ol>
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

function Row({
  change: { name, dependsOn },
  index,
  last,
  names,
  active,
  readOnly,
  save,
}: {
  change: OrderedChange;
  index: number;
  last: boolean;
  names: string[];
  active: string[];
  readOnly: boolean;
  save: (body: Save) => void;
}) {
  const current = dependsOn.map((dependency) => dependency.name);
  const choices = names.filter((other) => other !== name && !current.includes(other));
  const move = (to: 'up' | 'down', disabled: boolean) => (
    <button
      type="button"
      aria-label={`Move ${name} ${to}`}
      title={`Move ${to}`}
      disabled={disabled || readOnly}
      onClick={() => save({ change: name, move: to })}
      class="rounded-md border border-border p-1 disabled:opacity-40"
    >
      <Icon name={`chevron-${to}`} size={14} />
    </button>
  );
  return (
    <li class="flex flex-col gap-2 rounded-md border border-border p-3 text-sm" data-change={name}>
      <div class="flex items-center gap-2">
        <span class="tabular-nums text-text-muted">{index + 1}</span>
        <Link
          href={`/changes/${encodeURIComponent(name)}`}
          class="min-w-0 flex-1 truncate font-semibold"
        >
          {name}
        </Link>
        {move('up', index === 0)}
        {move('down', last)}
      </div>
      <div class="relative flex flex-wrap items-center gap-2">
        <span class="text-text-muted">
          {dependsOn.length > 0 ? 'Depends on' : 'Depends on nothing'}
        </span>
        {dependsOn.map((dependency) => (
          <span
            key={dependency.name}
            data-state={dependency.state}
            class="inline-flex items-center gap-1 rounded-sm border border-border px-1.5"
          >
            {dependency.name}
            <span class={dependency.state === 'archived' ? 'text-text-muted' : 'text-warning'}>
              {STATES[dependency.state]}
            </span>
            <button
              type="button"
              aria-label={`Remove ${dependency.name} from what ${name} depends on`}
              disabled={readOnly}
              onClick={() =>
                save({
                  change: name,
                  dependsOn: current.filter((other) => other !== dependency.name),
                })
              }
              class="text-text-muted hover:text-text"
            >
              <Icon name="x" size={12} />
            </button>
          </span>
        ))}
        {choices.length > 0 && !readOnly && (
          <DependencyPicker
            change={name}
            choices={choices}
            active={active}
            onChoose={(choice) => save({ change: name, dependsOn: [...current, choice] })}
          />
        )}
      </div>
    </li>
  );
}
