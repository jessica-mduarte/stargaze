import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import type {
  ActiveChangeListItem,
  AgentRequest,
  GroupsResponse,
  Phase,
  ProjectResponse,
  ProjectSummary,
  RequestsResponse,
  SpecImpact,
} from '../api/types';
import { PhaseBadge, WarningList, percent } from '../components/progress';
import { GroupsSection } from '../components/groups';
import { Notices } from '../components/notices';
import { StarCluster } from '../components/star-field';
import { NewChangeDialog } from '../components/new-change-dialog';
import { RequestForm, RequestList, SentStatus } from '../components/requests';
import { HealthList } from '../components/health';
import { useValidation } from '../components/validate';
import { useGuidedSetup } from '../components/guided-setup';
import { impactSize } from '../components/impact';
import { Icon } from '../theme/icons';
import { PHASE_STATES } from '../theme/states';

export function HomePage() {
  const project = useApi<ProjectResponse>('/api/project');
  const groups = useApi<GroupsResponse>('/api/groups');
  const requests = useApi<RequestsResponse>('/api/requests');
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
      {changes.length === 0 && <EmptyGuidance hasHistory={summary.archived > 0} />}
      {/* Home layout: the Changes window beside Notices and the latest agent actions. */}
      <div class="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr]">
        <Notices changes={changes} requests={requests.data?.requests ?? []} />
        <ChangeWindow changes={changes} />
        <AgentActions requests={requests.data?.requests ?? []} />
      </div>
    </div>
  );
}

/*
 * The page title with New change, Ask and Validate beside it. New change opens a popup; the
 * Ask form, the confirmation of a sent change and the validation result show under the title
 * line. The agent's requests have their own window on Home.
 */
function HomeHeader() {
  const [open, setOpen] = useState<'propose' | 'explore' | null>(null);
  const [sent, setSent] = useState<AgentRequest | null>(null);
  const validation = useValidation();
  const show = (form: typeof open) => {
    setSent(null);
    setOpen(form);
  };
  return (
    <section class="flex flex-col gap-3" aria-label="Ask the agent">
      <div class="relative flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-2xl font-semibold">Home</h1>
        <StarCluster seed={11} place="left-[22%] w-[40%]" />
        <div class="relative flex flex-wrap gap-2 text-sm">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => show('propose')}
            class="inline-flex items-center gap-1.5 rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
          >
            <Icon name="plus" size={14} />
            New change
          </button>
          <button
            type="button"
            aria-expanded={open === 'explore'}
            onClick={() => show(open === 'explore' ? null : 'explore')}
            class="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1"
          >
            <Icon name="message-circle" size={14} />
            Ask
          </button>
          {validation.button}
        </div>
      </div>
      <NewChangeDialog open={open === 'propose'} onClose={() => setOpen(null)} onSent={setSent} />
      {sent && <SentStatus request={sent} />}
      {open === 'explore' && <RequestForm kind="explore" />}
      {validation.result}
    </section>
  );
}

/** The Changes window on Home: the active changes in workflow order, filtered by name. */
function ChangeWindow({ changes }: { changes: ActiveChangeListItem[] }) {
  const [text, setText] = useState('');
  const query = text.trim().toLowerCase();
  const shown = changes.filter(
    (change) => query === '' || change.name.toLowerCase().includes(query),
  );
  const ordered = BLOCK_ORDER.flatMap((phase) => shown.filter((change) => change.phase === phase));
  return (
    <section
      aria-labelledby="changes-window"
      class="flex min-w-0 flex-col self-start overflow-hidden rounded-md border border-border bg-surface lg:col-start-1 lg:row-span-2 lg:row-start-1"
    >
      <div class="flex items-center justify-between gap-2 border-b border-border bg-surface-muted px-3 py-2">
        <h2 id="changes-window" class="text-base font-semibold">
          Changes
        </h2>
        <span class="text-sm tabular-nums text-text-muted">{changes.length} active</span>
      </div>
      <input
        type="search"
        placeholder="Filter by name"
        aria-label="Filter by name"
        value={text}
        onInput={(event) => setText(event.currentTarget.value)}
        class="mx-3 my-2 rounded-md border border-border bg-surface px-2 py-1 text-sm"
      />
      {ordered.length === 0 ? (
        <p class="px-3 pb-3 text-sm text-text-muted">
          {changes.length === 0 ? 'No active changes.' : 'No changes match this filter.'}
        </p>
      ) : (
        <ul class="max-h-[32rem] divide-y divide-border overflow-y-auto border-t border-border">
          {ordered.map((change) => (
            <li key={change.id}>
              <Link
                href={`/changes/${change.id}`}
                class="flex flex-col gap-1 px-3 py-2 hover:bg-surface-muted"
              >
                <span class="flex items-center gap-2">
                  <span class="min-w-0 flex-1 truncate font-medium">{change.name}</span>
                  <PhaseBadge phase={change.phase} />
                </span>
                <span class="flex items-center justify-between gap-2 text-xs tabular-nums text-text-muted">
                  {change.progress.completed} of {change.progress.total} tasks done
                  <ProblemBadge count={change.warnings.length} />
                </span>
                <Impact impact={change.impact} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const IMPACT_LEVELS = { none: 0, small: 1, medium: 2, large: 3 };

/** The change's effect on the specs: a three-step mark, its size and what it touches. */
function Impact({ impact }: { impact: SpecImpact }) {
  const size = impactSize(impact);
  const level = IMPACT_LEVELS[size];
  const parts = [
    impact.added && `${impact.added} added`,
    impact.modified && `${impact.modified} changed`,
    impact.removed && `${impact.removed} removed`,
    impact.renamed && `${impact.renamed} renamed`,
  ].filter(Boolean);
  return (
    <span class="flex flex-wrap items-center gap-x-2 text-xs text-text-muted">
      <span aria-hidden="true" class="font-mono tracking-tighter">
        {'▮'.repeat(level) + '▯'.repeat(3 - level)}
      </span>
      {level > 0 && (
        <span class="font-semibold text-text first-letter:uppercase">{size} impact</span>
      )}
      <span>
        {level > 0
          ? `${parts.join(', ')} in ${impact.specs} ${impact.specs === 1 ? 'spec' : 'specs'}`
          : 'No spec changes'}
      </span>
    </span>
  );
}

/** Marks a change whose files have problems; its page, which the row opens, lists them. */
function ProblemBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span class="inline-flex shrink-0 items-center gap-1 rounded-sm border border-border px-1 text-warning">
      <Icon name="triangle-alert" size={12} />
      {`${count} ${count === 1 ? 'problem' : 'problems'}`}
    </span>
  );
}

/** The latest requests the agent worked on, shown beside the Changes window. */
function AgentActions({ requests }: { requests: RequestsResponse['requests'] }) {
  return (
    <section
      aria-labelledby="agent-actions"
      class="flex min-w-0 flex-col self-start overflow-hidden rounded-md border border-border bg-surface lg:col-start-2"
    >
      <div class="border-b border-border bg-surface-muted px-3 py-2">
        <h2 id="agent-actions" class="text-base font-semibold">
          Latest agent actions
        </h2>
      </div>
      <div class="max-h-[32rem] overflow-y-auto p-3">
        <RequestList requests={requests} limitFinished={5} movable />
      </div>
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

/** The phase blocks, in workflow order. */
const BLOCK_ORDER = Object.keys(PHASE_STATES) as Phase[];

function Summary({ summary }: { summary: ProjectSummary }) {
  const active = Object.values(summary.activeByState).reduce((sum, count) => sum + count, 0);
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
