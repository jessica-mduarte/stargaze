import { Link } from 'wouter-preact';
import type { Group, GroupMember, GroupsResponse, MemberState } from '../api/types';
import { ProgressBar, STATE_LABELS, WarningList } from './progress';
import { StarCluster } from './star-field';

/*
 * Change groups, from the optional `openspec/.stargaze/groups.yaml` file. Without the
 * file nothing here renders.
 */

export const MEMBER_LABELS: Record<MemberState, string> = {
  ...STATE_LABELS,
  archived: 'Archived',
  planned: 'Planned',
};

const MEMBER_CLASSES: Record<MemberState, string> = {
  planning: 'bg-state-planning border-state-planning text-badge-text font-semibold',
  ready: 'bg-state-ready border-state-ready text-badge-text font-semibold',
  'in-progress': 'bg-state-in-progress border-state-in-progress text-badge-text font-semibold',
  complete: 'bg-state-complete border-state-complete text-badge-text font-semibold',
  archived: 'bg-state-archived border-state-archived text-badge-text font-semibold',
  // Dashed: the change does not exist yet.
  planned: 'border-state-planned border-dashed text-text',
};

export function MemberBadge({ state }: { state: MemberState }) {
  return (
    <span class={`rounded-sm border px-2 text-xs ${MEMBER_CLASSES[state]}`}>
      {MEMBER_LABELS[state]}
    </span>
  );
}

export function groupHref(id: string): string {
  return `/groups/${encodeURIComponent(id)}`;
}

/** Page of the change a member resolved to, or null when it is planned. */
export function memberHref(member: GroupMember): string | null {
  if (member.changeId === null) return null;
  const base = member.state === 'archived' ? '/history/' : '/changes/';
  return base + encodeURIComponent(member.changeId);
}

/** "2 of 5 changes done" */
export function doneText(group: Group): string {
  const total = group.members.length;
  return `${group.done} of ${total} ${total === 1 ? 'change' : 'changes'} done`;
}

/** The home page's groups section: hidden without groups, a warning when the file has problems. */
export function GroupsSection({ data }: { data: GroupsResponse | undefined }) {
  if (!data || (data.groups.length === 0 && data.warnings.length === 0)) return null;
  return (
    <section class="flex flex-col gap-2" aria-labelledby="groups-heading">
      <div class="relative">
        <h2 id="groups-heading" class="text-lg font-semibold">
          Groups
        </h2>
        <StarCluster seed={23} count={6} />
      </div>
      <WarningList warnings={data.warnings} />
      {data.groups.length > 0 && (
        <ul class="flex flex-col gap-2">
          {data.groups.map((group) => (
            <GroupRow key={group.id} group={group} />
          ))}
        </ul>
      )}
    </section>
  );
}

function GroupRow({ group }: { group: Group }) {
  const current = group.members.find((member) => member.current);
  const currentHref = current ? memberHref(current) : null;
  return (
    <li class="flex flex-col gap-2 rounded-md border border-border p-3" data-group={group.id}>
      <div class="flex flex-wrap items-center gap-3">
        <Link href={groupHref(group.id)} class="font-semibold">
          {group.title}
        </Link>
        <span class="text-sm text-text-muted">{doneText(group)}</span>
        <span class="ml-auto text-sm text-text-muted">
          {current ? (
            <>
              Current:{' '}
              {currentHref ? (
                <Link href={currentHref}>{current.name}</Link>
              ) : (
                <span>{current.name} (planned)</span>
              )}
            </>
          ) : group.members.length > 0 ? (
            'All changes done'
          ) : (
            'No changes yet'
          )}
        </span>
      </div>
      <ProgressBar
        completed={group.tasks.completed}
        total={group.tasks.total}
        label={`${group.title} tasks`}
      />
    </li>
  );
}

/** One small tag per group a change belongs to, each linking to the group's page. */
export function GroupTags({ groups }: { groups: readonly string[] | undefined }) {
  if (!groups || groups.length === 0) return null;
  return (
    <ul class="flex flex-wrap gap-1" aria-label="Groups">
      {groups.map((id) => (
        <li key={id}>
          <Link
            href={groupHref(id)}
            title={`Group ${id}`}
            class="rounded-sm border border-border px-1.5 text-xs text-text-muted"
          >
            {id}
          </Link>
        </li>
      ))}
    </ul>
  );
}
