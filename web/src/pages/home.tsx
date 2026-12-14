import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import type {
  ActiveChangeListItem,
  ChangeState,
  GroupsResponse,
  ProjectResponse,
  ProjectSummary,
} from '../api/types';
import {
  ArtifactChips,
  ProgressBar,
  STATE_LABELS,
  StateBadge,
  WarningList,
  percent,
} from '../components/progress';
import { GroupsSection, GroupTags } from '../components/groups';
import { StarCluster } from '../components/star-field';
import { ReviewBadge, reviewHref } from '../components/review';

const STATES = Object.keys(STATE_LABELS) as ChangeState[];

export function HomePage() {
  const project = useApi<ProjectResponse>('/api/project');
  const groups = useApi<GroupsResponse>('/api/groups');
  if (!project.data) {
    return project.error ? null : <p class="text-text-muted">Loading…</p>;
  }
  const { summary, changes, warnings } = project.data;

  return (
    <div class="flex flex-col gap-6">
      <div class="relative">
        <h1 class="text-2xl font-semibold">Changes</h1>
        <StarCluster seed={11} />
      </div>
      <Summary summary={summary} />
      <WarningList warnings={warnings} />
      <GroupsSection data={groups.data} />
      {changes.length === 0 ? (
        <EmptyGuidance hasHistory={summary.archived > 0} />
      ) : (
        <ChangeList changes={changes} />
      )}
    </div>
  );
}

function Summary({ summary }: { summary: ProjectSummary }) {
  const active = STATES.reduce((sum, state) => sum + summary.activeByState[state], 0);
  const byState = STATES.filter((state) => summary.activeByState[state] > 0)
    .map((state) => `${summary.activeByState[state]} ${STATE_LABELS[state].toLowerCase()}`)
    .join(', ');
  const { completed, total } = summary.tasks;

  return (
    <dl class="grid grid-cols-2 gap-4 sm:grid-cols-4" aria-label="Project summary">
      <SummaryItem term="Active changes" value={String(active)} detail={byState} />
      <SummaryItem
        term="Tasks done"
        value={total === 0 ? '—' : `${percent(completed, total)}%`}
        detail={total === 0 ? 'No tasks yet' : `${completed} of ${total}`}
      />
      <SummaryItem
        term="Specs"
        value={String(summary.specs)}
        detail={`${summary.requirements} ${summary.requirements === 1 ? 'requirement' : 'requirements'}`}
      />
      <SummaryItem term="Archived" value={String(summary.archived)} />
    </dl>
  );
}

function SummaryItem({ term, value, detail }: { term: string; value: string; detail?: string }) {
  return (
    <div class="rounded-md border border-border p-3">
      <dt class="text-sm text-text-muted">{term}</dt>
      <dd class="text-2xl font-semibold tabular-nums">{value}</dd>
      {detail && <dd class="text-sm text-text-muted">{detail}</dd>}
    </div>
  );
}

function ChangeList({ changes }: { changes: ActiveChangeListItem[] }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<ChangeState | 'all'>('all');
  const query = text.trim().toLowerCase();
  const shown = changes.filter(
    (change) =>
      (state === 'all' || change.state === state) &&
      (query === '' || change.name.toLowerCase().includes(query)),
  );
  const count = (filter: ChangeState | 'all') =>
    filter === 'all' ? changes.length : changes.filter((c) => c.state === filter).length;

  return (
    <section class="flex flex-col gap-3" aria-label="Active changes">
      <div class="flex flex-wrap items-center gap-3">
        <input
          type="search"
          placeholder="Filter by name"
          aria-label="Filter by name"
          value={text}
          onInput={(event) => setText(event.currentTarget.value)}
          class="rounded-md border border-border bg-surface px-2 py-1 text-sm"
        />
        <div role="group" aria-label="Filter by state" class="flex flex-wrap gap-1">
          {(['all', ...STATES] as const).map((filter) => (
            <button
              key={filter}
              type="button"
              aria-pressed={state === filter}
              onClick={() => setState(filter)}
              class={`rounded-md border px-2 py-1 text-sm ${
                state === filter
                  ? 'border-accent bg-accent text-accent-contrast'
                  : 'border-border text-text-muted'
              }`}
            >
              {filter === 'all' ? 'All' : STATE_LABELS[filter]} ({count(filter)})
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p class="text-text-muted">No changes match these filters.</p>
      ) : (
        <ul class="flex flex-col gap-2">
          {shown.map((change) => (
            <ChangeRow key={change.id} change={change} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ChangeRow({ change }: { change: ActiveChangeListItem }) {
  return (
    <li class="flex flex-col gap-2 rounded-md border border-border p-3" data-change={change.id}>
      <div class="flex flex-wrap items-center gap-3">
        <Link href={`/changes/${encodeURIComponent(change.id)}`} class="font-semibold">
          {change.name}
        </Link>
        <StateBadge state={change.state} />
        {change.review !== 'none' && (
          <ReviewBadge state={change.review} href={reviewHref(change)} />
        )}
        <GroupTags groups={change.groups} />
        {change.currentSection && (
          <span class="text-sm text-text-muted" title="Current section">
            {change.currentSection}
          </span>
        )}
        <div class="ml-auto">
          <ArtifactChips artifacts={change.artifacts} />
        </div>
      </div>
      <ProgressBar
        completed={change.progress.completed}
        total={change.progress.total}
        label={`${change.name} tasks`}
      />
      <WarningList warnings={change.warnings} />
    </li>
  );
}

function EmptyGuidance({ hasHistory }: { hasHistory: boolean }) {
  return (
    <section class="rounded-md border border-border p-6" aria-label="Getting started">
      <h2 class="text-lg font-semibold">{hasHistory ? 'No active changes' : 'No changes yet'}</h2>
      <p class="mt-2 text-text-muted">
        Start a change with OpenSpec: ask your agent to run{' '}
        <code class="font-mono">/opsx:propose &lt;what you want to build&gt;</code>, or run{' '}
        <code class="font-mono">openspec new change &lt;name&gt;</code> in a terminal. It shows up
        here as soon as its folder is created.
      </p>
      {hasHistory && (
        <p class="mt-2 text-text-muted">
          Finished changes are listed in <Link href="/history">History</Link>.
        </p>
      )}
    </section>
  );
}
