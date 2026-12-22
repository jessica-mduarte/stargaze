import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { useApi } from '../api/hooks';
import type {
  ActiveChangeResponse,
  ArtifactStatus,
  Change,
  ChangeResponse,
  Phase,
  DeltaSpec,
  ReviewRound,
  RequestKind,
  RequestsResponse,
  ReviewsResponse,
  SectionProgress,
  Task,
} from '../api/types';
import { docHref, documentList, encodePath, type DocumentEntry } from '../components/documents';
import { PhaseBadge, ProgressBar, WarningList } from '../components/progress';
import { Breadcrumbs } from '../components/breadcrumbs';
import {
  ARTIFACT_STATES,
  GATE_SKIPPED,
  PHASE_STATES,
  SECTION_COMPLETE,
  StateMark,
  type StateLook,
} from '../theme/states';
import { GroupTags } from '../components/groups';
import { ReviewBadge } from '../components/review';
import { ArchiveDialog, SteeringQuestion } from '../components/archive-dialog';
import { KIND_LABELS, RequestForm, RequestList } from '../components/requests';
import { NextStepLine, SplitHint } from '../components/next-step';
import { PhaseTrack } from '../components/phase-track';
import { gateFix, useGate, type Consent } from '../components/gate-notice';

/*
 * One change: its artifact pipeline, tasks grouped by section, delta specs and documents.
 * Archived changes (task 4.5) use the same page with `archived`, read from `/api/history/:id`.
 */

export interface ChangePageProps {
  id: string;
  archived?: boolean;
}

export function ChangePage({ id, archived = false }: ChangePageProps) {
  const base = `${archived ? '/history' : '/changes'}/${encodeURIComponent(id)}`;
  const change = useApi<ChangeResponse | ActiveChangeResponse>(`/api${base}`);
  const reviews = useApi<ReviewsResponse>(`/api${base}/reviews`);
  if (!change.data) {
    if (change.loading || !change.error) return <p class="text-text-muted">Loading…</p>;
    return (
      <div class="flex flex-col gap-2">
        <h1 class="text-2xl font-semibold">{id}</h1>
        <p class="text-error">Could not load this change: {change.error}</p>
        <Link href={archived ? '/history' : '/'}>Back to {archived ? 'history' : 'changes'}</Link>
      </div>
    );
  }
  const data = change.data;
  // Active changes carry their phase, gates and review state (add-workflow-phases).
  const active = archived ? null : (data as ActiveChangeResponse);
  // Active changes link the badge to their first document, which has the review panel.
  const firstDocument = archived ? undefined : documentList(data)[0];
  const review = reviews.data && (
    <ReviewBadge
      state={reviews.data.change.state}
      href={firstDocument && docHref(`${base}/docs`, data, firstDocument.path)}
    />
  );

  return (
    <div class="flex flex-col gap-8">
      <Header
        change={data}
        active={active}
        review={review}
        logHref={`${base}/log`}
        groups={data.groups}
      />
      {archived && <SteeringQuestion archivedAs={id} />}
      {active && <RequestBar change={active} />}
      <Pipeline artifacts={data.artifacts} schema={data.schema.name} />
      <Tasks change={data} />
      <Deltas deltas={data.deltas} change={data} docsBase={`${base}/docs`} />
      <Documents change={data} docsBase={`${base}/docs`} />
      {reviews.data && reviews.data.rounds.length > 0 && (
        <ReviewHistory rounds={reviews.data.rounds} docsBase={`${base}/docs`} />
      )}
    </div>
  );
}

/** The actions of an active change: requests to the agent, and archiving with no agent. */
const BAR_KINDS: RequestKind[] = ['revise', 'implement', 'verify', 'other'];

/** The Actions bar's primary button for each phase: the action of its next step. */
const PRIMARY: Record<Phase, RequestKind | null> = {
  planning: 'revise',
  // The next step is reviewing, a link on the next step line.
  'in-review': null,
  approved: 'implement',
  applying: 'implement',
  'ready-to-archive': 'archive',
};

function RequestBar({ change }: { change: ActiveChangeResponse }) {
  const [open, setOpen] = useState<RequestKind | null>(null);
  /** Set when Implement was opened through Continue anyway; sent with the request. */
  const [consent, setConsent] = useState<Consent | undefined>(undefined);
  const requests = useApi<RequestsResponse>(
    `/api/requests?change=${encodeURIComponent(change.id)}`,
  );
  const implementGate = useGate('implement', change.gates.implement, gateFix('implement', change));
  const show = (kind: RequestKind | null, withConsent?: Consent) => {
    setConsent(withConsent);
    setOpen(kind);
  };
  const toggle = (kind: RequestKind) => {
    if (open === kind) return show(null);
    if (kind === 'implement') implementGate.guard((given) => show('implement', given));
    else show(kind);
  };
  const primary = PRIMARY[change.phase];
  return (
    <section class="flex flex-col gap-3" aria-label="Actions">
      <NextStepLine change={change} onArchive={() => show('archive')} />
      <SplitHint change={change} />
      <div role="group" aria-label="Change actions" class="flex flex-wrap gap-2 text-sm">
        {[...BAR_KINDS, 'archive' as const].map((kind) => (
          <button
            key={kind}
            type="button"
            aria-expanded={open === kind}
            data-primary={kind === primary ? 'true' : undefined}
            onClick={() => toggle(kind)}
            class={
              kind === primary
                ? 'rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast'
                : 'rounded-md border border-border px-3 py-1'
            }
          >
            {KIND_LABELS[kind]}
          </button>
        ))}
      </div>
      {implementGate.notice}
      {open === 'archive' ? (
        <ArchiveDialog
          change={change}
          review={change.review}
          gate={change.gates.archive}
          onClose={() => show(null)}
        />
      ) : (
        open && (
          <RequestForm
            key={open}
            kind={open}
            change={change.id}
            sections={change.sections}
            tasks={change.tasks}
            continueAnyway={open === 'implement' ? consent : undefined}
          />
        )
      )}
      {requests.data && <RequestList requests={requests.data.requests} showChange={false} />}
    </section>
  );
}

function Header({
  change,
  active,
  review,
  logHref,
  groups,
}: {
  change: Change;
  /** The same change with its phase; null when archived. */
  active: ActiveChangeResponse | null;
  review: ComponentChildren;
  logHref: string;
  groups: string[];
}) {
  const look = active ? PHASE_STATES[active.phase] : undefined;
  return (
    <header class="flex flex-col gap-3">
      <Breadcrumbs
        items={[
          change.archived ? { label: 'History', href: '/history' } : { label: 'Home', href: '/' },
          { label: change.name, mono: true },
        ]}
      />
      <div class="flex flex-wrap items-center gap-3">
        <h1 class="font-mono text-2xl font-semibold">{change.name}</h1>
        {active && <PhaseBadge phase={active.phase} />}
        {active?.gateSkipped && <StateMark look={GATE_SKIPPED} />}
        {review}
        <GroupTags groups={groups} />
        {change.archived && (
          <>
            <span class="text-sm text-text-muted">
              Archived{change.archivedOn ? ` on ${change.archivedOn}` : ''} (read-only)
            </span>
          </>
        )}
      </div>
      <p class="text-sm text-text-muted">
        <code class="font-mono">{change.path}</code> · schema {change.schema.name} ·{' '}
        <Link href={logHref}>Implementation log</Link>
      </p>
      {active && <PhaseTrack phase={active.phase} />}
      <ProgressBar
        completed={change.progress.completed}
        total={change.progress.total}
        label={`${change.name} tasks`}
        look={look}
      />
      <WarningList warnings={change.warnings} />
    </header>
  );
}

function Pipeline({ artifacts, schema }: { artifacts: ArtifactStatus[]; schema: string }) {
  return (
    <section class="flex flex-col gap-3" aria-labelledby="pipeline-heading">
      <h2 id="pipeline-heading" class="text-lg font-semibold">
        Artifacts
      </h2>
      {artifacts.length === 0 ? (
        <p class="text-text-muted">
          The schema "{schema}" was not found, so artifact status is unknown.
        </p>
      ) : (
        <ol class="flex flex-wrap gap-2" aria-label="Artifact pipeline">
          {artifacts.map((artifact) => (
            <li
              key={artifact.id}
              data-artifact={artifact.id}
              class="flex min-w-36 flex-col items-start gap-1 rounded-md border border-border p-2"
            >
              <span class="font-semibold">{artifact.id}</span>
              <StateMark look={ARTIFACT_STATES[artifact.status]} />
              {artifact.status === 'blocked' && artifact.missing.length > 0 && (
                <span class="text-sm">Waiting for {artifact.missing.join(', ')}</span>
              )}
              {artifact.status !== 'blocked' && artifact.requires.length > 0 && (
                <span class="text-xs text-text-muted">Needs {artifact.requires.join(', ')}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function sameSection(task: Task | null, section: SectionProgress): boolean {
  return task !== null && task.file === section.file && task.section === section.heading;
}

function Tasks({ change }: { change: Change }) {
  const files = new Set(change.sections.map((section) => section.file));
  return (
    <section class="flex flex-col gap-4" aria-labelledby="tasks-heading">
      <h2 id="tasks-heading" class="text-lg font-semibold">
        Tasks
      </h2>
      {change.sections.length === 0 ? (
        <p class="text-text-muted">This change has no tasks yet.</p>
      ) : (
        change.sections.map((section) => (
          <Section
            key={`${section.file}#${section.heading ?? ''}`}
            section={section}
            tasks={change.tasks.filter(
              (task) => task.file === section.file && task.section === section.heading,
            )}
            current={change.currentTask}
            showFile={files.size > 1}
          />
        ))
      )}
    </section>
  );
}

function Section({
  section,
  tasks,
  current,
  showFile,
  look,
}: {
  section: SectionProgress;
  tasks: Task[];
  current: Task | null;
  showFile: boolean;
  /** Fill the bars in this look's color; the progress gradient without one. */
  look?: StateLook;
}) {
  const isCurrent = sameSection(current, section);
  const title = section.heading ?? 'Tasks';
  return (
    <section
      class={`flex flex-col gap-2 rounded-md border p-3 ${isCurrent ? 'border-accent' : 'border-border'}`}
      aria-label={title}
      aria-current={isCurrent ? 'step' : undefined}
      data-section={title}
    >
      <div class="flex flex-wrap items-center gap-3">
        <h3 class="font-semibold">{title}</h3>
        {showFile && <code class="font-mono text-sm text-text-muted">{section.file}</code>}
        {section.complete && <StateMark look={SECTION_COMPLETE} />}
        {isCurrent && (
          <span class="rounded-sm border border-accent px-2 text-xs text-accent">Current</span>
        )}
      </div>
      <ProgressBar
        completed={section.completed}
        total={section.total}
        label={`${title} tasks`}
        look={look}
      />
      <ul class="flex flex-col gap-1">
        {tasks.map((task) => (
          <TaskRow
            key={task.line}
            task={task}
            current={current !== null && current.file === task.file && current.line === task.line}
          />
        ))}
      </ul>
    </section>
  );
}

function TaskRow({ task, current }: { task: Task; current: boolean }) {
  const status = task.done ? 'done' : task.inProgress ? 'in progress' : 'not done';
  const mark = task.done ? '☑' : task.inProgress ? '◐' : '☐';
  const markClass = task.done || task.inProgress ? 'text-text' : 'text-text-muted';
  return (
    <li
      class={`flex gap-2 rounded-sm px-2 py-1 ${current ? 'bg-surface-muted font-semibold' : ''}`}
      style={{ marginLeft: `${task.level * 1.5}rem` }}
      aria-current={current ? 'true' : undefined}
      data-task={task.id ?? `line-${task.line}`}
      data-status={status}
    >
      <span class={markClass} aria-hidden="true">
        {mark}
      </span>
      <span class="sr-only">{status}: </span>
      <span class={task.done ? 'text-text-muted' : ''}>
        {task.id && <span class="tabular-nums">{task.id} </span>}
        {task.text}
      </span>
      {current && <span class="ml-auto text-xs text-accent">Current task</span>}
    </li>
  );
}

const DELTA_GROUPS = [
  { key: 'added', label: 'Added', class: 'text-text' },
  { key: 'modified', label: 'Modified', class: 'text-text' },
  { key: 'removed', label: 'Removed', class: 'text-text' },
  { key: 'renamed', label: 'Renamed', class: 'text-text' },
] as const;

function deltaNames(delta: DeltaSpec, key: (typeof DELTA_GROUPS)[number]['key']): string[] {
  if (key === 'removed') return delta.removed;
  if (key === 'renamed') return delta.renamed.map((rename) => `${rename.from} → ${rename.to}`);
  return delta[key].map((requirement) => requirement.name);
}

function Deltas({
  deltas,
  change,
  docsBase,
}: {
  deltas: DeltaSpec[];
  change: Change;
  docsBase: string;
}) {
  return (
    <section class="flex flex-col gap-3" aria-labelledby="deltas-heading">
      <h2 id="deltas-heading" class="text-lg font-semibold">
        Spec changes
      </h2>
      {deltas.length === 0 ? (
        <p class="text-text-muted">This change has no delta specs.</p>
      ) : (
        <ul class="flex flex-col gap-2">
          {deltas.map((delta) => (
            <li key={delta.id} class="rounded-md border border-border p-3" data-delta={delta.id}>
              <Link href={docHref(docsBase, change, delta.path)} class="font-mono font-semibold">
                {delta.id}
              </Link>
              <dl class="mt-1 flex flex-col gap-1 text-sm">
                {DELTA_GROUPS.map(({ key, label, class: color }) => {
                  const names = deltaNames(delta, key);
                  if (names.length === 0) return null;
                  return (
                    <div key={key} class="flex gap-2">
                      <dt class={`w-20 shrink-0 ${color}`}>
                        {label} ({names.length})
                      </dt>
                      <dd>{names.join(', ')}</dd>
                    </div>
                  );
                })}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Documents({ change, docsBase }: { change: Change; docsBase: string }) {
  const documents = documentList(change);
  const list = (entries: DocumentEntry[], label: string) => (
    <ul class="flex flex-wrap gap-2" aria-label={label}>
      {entries.map((document) => (
        <li key={document.path}>
          <Link
            href={docHref(docsBase, change, document.path)}
            class="rounded-md border border-border px-2 py-1 text-sm"
            title={document.path}
          >
            {document.label}
          </Link>
        </li>
      ))}
    </ul>
  );
  const plan = documents.filter((document) => !document.other);
  const other = documents.filter((document) => document.other);
  return (
    <section class="flex flex-col gap-3" aria-labelledby="documents-heading">
      <h2 id="documents-heading" class="text-lg font-semibold">
        Documents
      </h2>
      {documents.length === 0 && <p class="text-text-muted">No documents written yet.</p>}
      {plan.length > 0 && list(plan, 'Documents')}
      {other.length > 0 && (
        <>
          <h3 class="text-sm font-semibold text-text-muted">Other files</h3>
          {list(other, 'Other files')}
        </>
      )}
    </section>
  );
}

/** Every review round of the change, newest first. Read-only. */
function ReviewHistory({ rounds, docsBase }: { rounds: ReviewRound[]; docsBase: string }) {
  return (
    <section class="flex flex-col gap-3" aria-labelledby="review-history-heading">
      <h2 id="review-history-heading" class="text-lg font-semibold">
        Review history
      </h2>
      <ol class="flex flex-col gap-3">
        {[...rounds].reverse().map((round) => (
          <li
            key={round.id}
            data-round={round.id}
            class="flex flex-col gap-1 rounded-md border border-border p-3 text-sm"
          >
            <div class="flex flex-wrap items-center gap-2">
              <ReviewBadge state={round.status} />
              <span>
                {round.scope.type === 'change'
                  ? 'Whole change'
                  : `Artifact: ${round.scope.artifact}`}
              </span>
              <span class="text-text-muted">
                Requested by {round.requestedBy} on {round.requestedAt.slice(0, 10)}
                {round.decidedAt && ` · decided on ${round.decidedAt.slice(0, 10)}`}
              </span>
            </div>
            {round.message && <p class="whitespace-pre-wrap">{round.message}</p>}
            {round.comments.length > 0 && (
              <ul aria-label="Comments" class="flex flex-col gap-1">
                {round.comments.map((comment, index) => (
                  <li key={index}>
                    <Link
                      href={`${docsBase}/${encodePath(comment.file)}`}
                      class="font-mono text-text-muted"
                    >
                      {comment.file}:{comment.startLine}
                    </Link>{' '}
                    — “{comment.quote}” — {comment.text}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
