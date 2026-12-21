import { Link } from 'wouter-preact';
import { Breadcrumbs } from '../components/breadcrumbs';
import { useApi } from '../api/hooks';
import type { Group, GroupMember } from '../api/types';
import { doneText, MemberBadge, memberHref } from '../components/groups';
import { ProgressBar } from '../components/progress';
import { MEMBER_STATES } from '../theme/states';

/** One group: its progress and its members in the order the groups file lists them. */
export function GroupPage({ id }: { id: string }) {
  const group = useApi<Group>(`/api/groups/${encodeURIComponent(id)}`);
  if (!group.data) {
    if (group.loading || !group.error) return <p class="text-text-muted">Loading…</p>;
    return (
      <div class="flex flex-col gap-2">
        <h1 class="text-2xl font-semibold">{id}</h1>
        <p class="text-error">Could not load this group: {group.error}</p>
        <Link href="/">Back to changes</Link>
      </div>
    );
  }
  const data = group.data;

  return (
    <div class="flex flex-col gap-6">
      <header class="flex flex-col gap-2">
        <Breadcrumbs items={[{ label: 'Changes', href: '/' }, { label: data.title }]} />
        <h1 class="text-2xl font-semibold">{data.title}</h1>
        {data.description && <p class="text-text-muted">{data.description}</p>}
        <p class="text-sm text-text-muted" data-group-progress>
          {doneText(data)}
          {data.current && (
            <>
              {' · Current: '}
              <span class="font-mono">{data.current}</span>
            </>
          )}
          {!data.current && data.members.length > 0 && <> · All changes done</>}
        </p>
        <ProgressBar
          completed={data.tasks.completed}
          total={data.tasks.total}
          label={`${data.title} tasks`}
        />
      </header>

      <section class="flex flex-col gap-3" aria-labelledby="members-heading">
        <h2 id="members-heading" class="text-lg font-semibold">
          Changes
        </h2>
        {data.members.length === 0 ? (
          <p class="text-text-muted">This group lists no changes yet.</p>
        ) : (
          <ol class="flex flex-col gap-2">
            {data.members.map((member, index) => (
              <MemberRow key={member.name} member={member} position={index + 1} />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function MemberRow({ member, position }: { member: GroupMember; position: number }) {
  const href = memberHref(member);
  return (
    <li
      class={`flex flex-col gap-2 rounded-md border p-3 ${
        member.current ? 'border-accent' : 'border-border'
      }`}
      data-member={member.name}
      aria-current={member.current ? 'step' : undefined}
    >
      <div class="flex flex-wrap items-center gap-3">
        <span class="w-6 text-sm tabular-nums text-text-muted">{position}.</span>
        {href ? (
          <Link href={href} class="font-mono font-semibold">
            {member.name}
          </Link>
        ) : (
          <span class="font-mono font-semibold">{member.name}</span>
        )}
        <MemberBadge state={member.state} />
        {member.current && <span class="text-sm font-semibold">Current</span>}
        {member.currentSection && (
          <span class="text-sm text-text-muted" title="Current section">
            {member.currentSection}
          </span>
        )}
        {member.state === 'planned' && <span class="text-sm text-text-muted">Not created yet</span>}
      </div>
      {member.state !== 'planned' && (
        <ProgressBar
          completed={member.progress?.completed ?? 0}
          total={member.progress?.total ?? 0}
          label={`${member.name} tasks`}
          look={MEMBER_STATES[member.state]}
        />
      )}
    </li>
  );
}
