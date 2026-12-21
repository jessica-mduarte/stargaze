import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import type {
  ActiveChangeListItem,
  ChangeState,
  GroupsResponse,
  ProjectResponse,
  ProjectSummary,
  RequestKind,
  RequestsResponse,
  SpecImpact,
} from '../api/types';
import {
  ProgressBar,
  STATE_LABELS,
  StateBadge,
  WarningList,
  percent,
} from '../components/progress';
import { GroupsSection, GroupTags } from '../components/groups';
import { StarCluster } from '../components/star-field';
import { ReviewBadge, reviewHref } from '../components/review';
import { RequestForm, RequestList } from '../components/requests';
import { HealthList } from '../components/health';
import { useValidation } from '../components/validate';
import { NextStepLine } from '../components/next-step';
import { useGuidedSetup } from '../components/guided-setup';
import { impactSize, type ImpactSize } from '../components/impact';
import { Icon } from '../theme/icons';
import { CHANGE_STATES, StateIcon } from '../theme/states';

export { impactSize };

const STATES = Object.keys(STATE_LABELS) as ChangeState[];

export function HomePage() {
  const project = useApi<ProjectResponse>('/api/project');
  const groups = useApi<GroupsResponse>('/api/groups');
  if (!project.data) {
    return project.error ? null : <p class="text-text-muted">Loading…</p>;
  }
  const { summary, changes, warnings, steering } = project.data;

  return (
    <div class="flex flex-col gap-6">
      <HomeHeader />
      <Summary summary={summary} />
      {!steering && <SteeringOffer />}
      {/* The steering offer above already says what the health check would. */}
      <HealthList hide={steering ? [] : ['steering']} />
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

/*
 * Layout C: the page title with New change, Ask and Validate beside it; their forms, the
 * agent's requests and the validation result open under the title line.
 */
function HomeHeader() {
  const [open, setOpen] = useState<RequestKind | null>(null);
  const requests = useApi<RequestsResponse>('/api/requests');
  const validation = useValidation();
  const toggle = (kind: RequestKind) => setOpen(open === kind ? null : kind);
  return (
    <section class="flex flex-col gap-3" aria-label="Ask the agent">
      <div class="relative flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-2xl font-semibold">Changes</h1>
        <StarCluster seed={11} place="left-[22%] w-[40%]" />
        <div class="relative flex flex-wrap gap-2 text-sm">
          <button
            type="button"
            aria-expanded={open === 'propose'}
            onClick={() => toggle('propose')}
            class="inline-flex items-center gap-1.5 rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
          >
            <Icon name="plus" size={14} />
            New change
          </button>
          <button
            type="button"
            aria-expanded={open === 'explore'}
            onClick={() => toggle('explore')}
            class="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1"
          >
            <Icon name="message-circle" size={14} />
            Ask
          </button>
          {validation.button}
        </div>
      </div>
      {open && <RequestForm key={open} kind={open} />}
      {validation.result}
      {requests.data && <RequestList requests={requests.data.requests} limitFinished={5} />}
    </section>
  );
}

/** Offered while `config.yaml` has no project context (add-project-onboarding). */
function SteeringOffer() {
  const setup = useGuidedSetup();
  return (
    <section
      aria-label="Project steering"
      class="flex flex-col gap-2 rounded-md border border-accent px-4 py-3"
    >
      <p>
        This project has no steering yet: the context in{' '}
        <code class="font-mono">openspec/config.yaml</code> that every change is planned against.
        Describe the project, and the agent writes it with the first change.
      </p>
      <div class="flex flex-wrap gap-2">
        {setup.available && (
          <button
            type="button"
            onClick={setup.open}
            class="rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
          >
            Set up step by step
          </button>
        )}
        <Link
          href="/onboarding"
          class={
            setup.available
              ? 'rounded-md border border-accent px-3 py-1'
              : 'rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast'
          }
        >
          {setup.available ? 'All questions on one page' : "Set up the project's steering"}
        </Link>
      </div>
    </section>
  );
}

/** Order of the state blocks: what is moving now first. */
const BLOCK_ORDER: ChangeState[] = ['in-progress', 'ready', 'planning', 'complete'];

/** One plain sentence under each block title, for readers new to OpenSpec. */
const BLOCK_HINTS: Record<ChangeState, string> = {
  'in-progress': 'Tasks are being done now.',
  ready: 'Planned and waiting for work to start.',
  planning: 'The plan is still being written.',
  complete: 'Every task is done; waiting to be archived.',
};

function Summary({ summary }: { summary: ProjectSummary }) {
  const active = STATES.reduce((sum, state) => sum + summary.activeByState[state], 0);
  const { completed, total } = summary.tasks;
  const parts = [
    `${active} active ${active === 1 ? 'change' : 'changes'}`,
    total === 0
      ? 'no tasks yet'
      : `${completed} of ${total} tasks done (${percent(completed, total)}%)`,
    `${summary.specs} ${summary.specs === 1 ? 'spec' : 'specs'} with ${summary.requirements} ${summary.requirements === 1 ? 'requirement' : 'requirements'}`,
    `${summary.archived} archived`,
  ];
  return (
    <p class="text-text-muted" aria-label="Project summary">
      {parts.map((part, index) => (
        <span key={index}>
          {index > 0 && <span aria-hidden="true"> · </span>}
          {part}
        </span>
      ))}
    </p>
  );
}

const IMPACT_LABELS: Record<ImpactSize, string> = {
  none: 'None',
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
};
const IMPACT_LEVEL: Record<ImpactSize, number> = { none: 0, small: 1, medium: 2, large: 3 };

function impactDetail(impact: SpecImpact): string {
  const parts = [
    impact.added && `${impact.added} added`,
    impact.modified && `${impact.modified} changed`,
    impact.removed && `${impact.removed} removed`,
    impact.renamed && `${impact.renamed} renamed`,
  ].filter(Boolean);
  if (parts.length === 0) return 'No spec changes';
  return `${parts.join(', ')} in ${impact.specs} ${impact.specs === 1 ? 'spec' : 'specs'}`;
}

function Impact({ impact }: { impact: SpecImpact }) {
  const size = impactSize(impact);
  const level = IMPACT_LEVEL[size];
  return (
    <div class="flex flex-col">
      <span class="flex items-center gap-2">
        <span aria-hidden="true" class="font-mono tracking-tighter">
          {'▮'.repeat(level)}
          <span class="text-text-muted opacity-50">{'▯'.repeat(3 - level)}</span>
        </span>
        <span class={size === 'none' ? 'text-text-muted' : 'font-semibold'}>
          {IMPACT_LABELS[size]}
        </span>
      </span>
      <span class="text-xs text-text-muted">{impactDetail(impact)}</span>
    </div>
  );
}

function Documents({ change }: { change: ActiveChangeListItem }) {
  const written = change.artifacts.filter((a) => a.status === 'done' || a.status === 'skipped');
  const blocked = change.artifacts.filter((a) => a.status === 'blocked');
  return (
    <div class="flex flex-col">
      <span class="tabular-nums">
        {written.length} of {change.artifacts.length} written
      </span>
      {blocked.length > 0 && (
        <span class="text-xs text-text-muted">Waiting: {blocked.map((a) => a.id).join(', ')}</span>
      )}
    </div>
  );
}

function ChangeList({ changes }: { changes: ActiveChangeListItem[] }) {
  const [text, setText] = useState('');
  const query = text.trim().toLowerCase();
  const shown = changes.filter(
    (change) => query === '' || change.name.toLowerCase().includes(query),
  );

  return (
    <section class="flex flex-col gap-6" aria-label="Active changes">
      <input
        type="search"
        placeholder="Filter by name"
        aria-label="Filter by name"
        value={text}
        onInput={(event) => setText(event.currentTarget.value)}
        class="w-64 rounded-md border border-border bg-surface px-2 py-1 text-sm"
      />
      {shown.length === 0 ? (
        <p class="text-text-muted">No changes match this filter.</p>
      ) : (
        BLOCK_ORDER.map((state) => {
          const rows = shown.filter((change) => change.state === state);
          return rows.length === 0 ? null : <StateBlock key={state} state={state} changes={rows} />;
        })
      )}
    </section>
  );
}

function StateBlock({ state, changes }: { state: ChangeState; changes: ActiveChangeListItem[] }) {
  const headingId = `block-${state}`;
  return (
    <section class="flex flex-col gap-2" aria-labelledby={headingId}>
      <div class="flex items-baseline gap-3">
        <h2 id={headingId} class="flex items-center gap-2 text-lg font-semibold">
          <StateBadge state={state} />
          <span class="tabular-nums text-text-muted">{changes.length}</span>
        </h2>
        <p class="text-sm text-text-muted">{BLOCK_HINTS[state]}</p>
      </div>
      <div class="overflow-x-auto rounded-md border border-border">
        <table class="w-full min-w-[60rem] table-fixed border-collapse text-sm">
          <thead>
            <tr class="border-b border-border text-left text-xs uppercase tracking-wide text-text-muted">
              <th scope="col" class="px-3 py-2 font-medium">
                Change
              </th>
              <th scope="col" class="w-44 px-3 py-2 font-medium">
                Now working on
              </th>
              <th scope="col" class="w-48 px-3 py-2 font-medium">
                Tasks
              </th>
              <th scope="col" class="w-44 px-3 py-2 font-medium">
                Impact on specs
              </th>
              <th scope="col" class="w-32 px-3 py-2 font-medium">
                Documents
              </th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <ChangeRow key={change.id} change={change} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ChangeRow({ change }: { change: ActiveChangeListItem }) {
  const [open, setOpen] = useState(false);
  const problems = change.warnings.length;
  return (
    <>
      <tr class="border-b border-border-subtle align-top last:border-b-0" data-change={change.id}>
        <td class="px-3 py-2">
          <div class="flex flex-wrap items-center gap-2">
            <StateIcon look={CHANGE_STATES[change.state]} />
            <Link
              href={`/changes/${encodeURIComponent(change.id)}`}
              class="font-mono font-semibold"
            >
              {change.name}
            </Link>
            {change.review !== 'none' && (
              <ReviewBadge state={change.review} href={reviewHref(change)} />
            )}
            <GroupTags groups={change.groups} />
            {problems > 0 && (
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                class="inline-flex items-center gap-1 rounded-sm border border-border px-1 text-xs text-warning"
              >
                <Icon name="triangle-alert" size={12} />
                {problems} {problems === 1 ? 'problem' : 'problems'}
              </button>
            )}
          </div>
          <NextStepLine change={change} review={change.review} />
        </td>
        <td class="px-3 py-2 text-text-muted">{change.currentSection ?? '—'}</td>
        <td class="px-3 py-2">
          <ProgressBar
            completed={change.progress.completed}
            total={change.progress.total}
            label={`${change.name} tasks`}
            look={CHANGE_STATES[change.state]}
          />
        </td>
        <td class="px-3 py-2">
          <Impact impact={change.impact} />
        </td>
        <td class="px-3 py-2">
          <Documents change={change} />
        </td>
      </tr>
      {open && (
        <tr class="border-b border-border-subtle">
          <td colSpan={5} class="bg-surface-muted px-3 py-2">
            <WarningList warnings={change.warnings} />
          </td>
        </tr>
      )}
    </>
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
