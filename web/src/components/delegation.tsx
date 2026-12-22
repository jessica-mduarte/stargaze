import { useState } from 'preact/hooks';
import {
  assignable,
  type AssignableSection,
  type Delegation,
  partsOf,
} from '../../../src/stargaze/delegation';
import { useLanes } from '../api/hooks';
import type { AgentRequest, Task } from '../api/types';
import { Icon } from '../theme/icons';
import { useAgentChoice } from './agent-choice';
import { laneName, laneWithModel } from './lane-name';

/*
 * Delegation (add-task-delegation D9): in the Implement form, who does which section or task;
 * in the request list, where a delegated request stands. The parts come from the server's own
 * module, so the form counts exactly the parts that will be sent.
 */

const select = 'min-w-0 rounded-md border border-border p-1';

/** The user's choices without those for work that is finished, or after the last section. */
function current(choice: Delegation, sections: AssignableSection[]): Delegation {
  const keep = (map: Record<string, string> = {}, names: (string | null)[]) =>
    Object.fromEntries(Object.entries(map).filter(([name, lane]) => lane && names.includes(name)));
  return {
    lane: choice.lane,
    sections: keep(
      choice.sections,
      sections.filter((section) => section.assignable).map((section) => section.heading),
    ),
    tasks: keep(
      choice.tasks,
      sections.flatMap((section) => section.tasks.map((task) => task.number)),
    ),
  };
}

/**
 * Who does the work: one agent, as before, or the lanes the user chooses. `value` is null for one
 * agent. Nothing is shown for a project with one lane.
 */
export function DelegationFields({
  tasks,
  limit,
  value,
  onChange,
}: {
  tasks: Task[];
  /** The last section to implement; empty for all. */
  limit: string;
  value: Delegation | null;
  onChange: (value: Delegation | null) => void;
}) {
  const lanes = useLanes();
  const agents = useAgentChoice();
  const [opened, setOpened] = useState<string[]>([]);
  if (!lanes || lanes.length < 2) return null;
  const work = assignable(tasks);
  if ('problem' in work) {
    return <p class="text-text-muted">The work cannot be split between lanes. {work.problem}</p>;
  }
  const last = work.sections.findIndex((section) => section.heading === limit);
  const sections = limit ? work.sections.slice(0, last + 1) : work.sections;
  const delegate = value && current(value, sections);
  const name = (id: string) => laneWithModel(id, lanes, agents);
  const names = lanes.map((lane) => ({ id: lane.id, name: name(lane.id) }));
  const parts = delegate ? partsOf(tasks, delegate, limit || undefined) : [];
  const used = new Set(parts.map((part) => part.lane)).size;
  const assign = (field: 'sections' | 'tasks', key: string, lane: string) =>
    onChange({ ...value!, [field]: { ...value![field], [key]: lane } });

  return (
    <fieldset class="flex min-w-0 flex-col gap-2">
      <legend class="mb-1">Who does it</legend>
      <div class="flex flex-wrap gap-x-4 gap-y-1">
        <label class="flex items-center gap-1.5">
          <input type="radio" name="who" checked={!value} onChange={() => onChange(null)} />
          One agent for everything
        </label>
        <label class="flex items-center gap-1.5">
          <input
            type="radio"
            name="who"
            checked={value !== null}
            onChange={() => onChange({ lane: lanes[0]!.id })}
          />
          Choose who does what
        </label>
      </div>
      {delegate && (
        <div class="flex flex-col rounded-md border border-border-subtle">
          <label class="flex flex-wrap items-center justify-between gap-2 bg-surface-muted p-2 font-semibold">
            Whole change
            <select
              value={delegate.lane}
              class={`${select} font-normal`}
              onChange={(event) => onChange({ ...value!, lane: event.currentTarget.value })}
            >
              {names.map((lane) => (
                <option key={lane.id} value={lane.id}>
                  {lane.name}
                </option>
              ))}
            </select>
          </label>
          <ul class="flex flex-col" aria-label="Sections">
            {sections.map((section, index) => {
              const { heading } = section;
              const title = heading ?? 'Before the first section';
              const key = `${index} ${title}`;
              const open = opened.includes(key);
              const chosen = (heading !== null && delegate.sections?.[heading]) || '';
              const inherited = chosen || delegate.lane;
              return (
                <li key={key} class="flex flex-col border-t border-border-subtle">
                  <div class="flex flex-wrap items-center gap-2 p-2">
                    {section.tasks.length > 0 ? (
                      <button
                        type="button"
                        aria-expanded={open}
                        class="flex min-w-0 flex-1 items-center gap-1 text-left"
                        onClick={() =>
                          setOpened(open ? opened.filter((item) => item !== key) : [...opened, key])
                        }
                      >
                        <Icon name="chevron-down" size={14} class={open ? '' : '-rotate-90'} />
                        <span class="min-w-0">{title}</span>
                      </button>
                    ) : (
                      <span class="min-w-0 flex-1 pl-[18px]">{title}</span>
                    )}
                    {section.assignable && (
                      <LaneSelect
                        label={title}
                        chosen={chosen}
                        inherited={delegate.lane}
                        onChoose={(lane) => assign('sections', heading!, lane)}
                        lanes={names}
                      />
                    )}
                  </div>
                  {open && (
                    <ul class="flex flex-col gap-1 pr-2 pb-2 pl-7" aria-label={`Tasks: ${title}`}>
                      {section.tasks.map(({ number, text }) => (
                        <li key={number} class="flex items-center gap-2">
                          <span class="min-w-0 flex-1 truncate text-text-muted" title={text}>
                            {number} {text}
                          </span>
                          <LaneSelect
                            label={`Task ${number}`}
                            chosen={delegate.tasks?.[number] ?? ''}
                            inherited={inherited}
                            onChoose={(lane) => assign('tasks', number, lane)}
                            lanes={names}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          <p class="border-t border-border-subtle p-2 text-text-muted" aria-live="polite">
            {used > 1
              ? `${parts.length} parts in ${used} lanes, one after another. Each lane reads the ` +
                'plan in its own conversation, which uses more tokens than one lane doing everything.'
              : `Everything goes to ${laneName(delegate.lane && (parts[0]?.lane ?? delegate.lane))}.`}
          </p>
        </div>
      )}
    </fieldset>
  );
}

/** A lane for one section or task; muted while it takes the lane above it. */
function LaneSelect({
  label,
  chosen,
  inherited,
  lanes,
  onChoose,
}: {
  label: string;
  chosen: string;
  /** The lane it takes without a choice of its own. */
  inherited: string;
  lanes: { id: string; name: string }[];
  onChoose: (lane: string) => void;
}) {
  return (
    <select
      aria-label={`Lane for ${label}`}
      value={chosen}
      class={`${select} max-w-[55%] ${chosen ? '' : 'text-text-muted'}`}
      onChange={(event) => onChoose(event.currentTarget.value)}
    >
      <option value="">{lanes.find((lane) => lane.id === inherited)?.name}</option>
      {/* The inherited lane is there already. */}
      {lanes
        .filter((lane) => lane.id !== inherited || lane.id === chosen)
        .map((lane) => (
          <option key={lane.id} value={lane.id}>
            {lane.name}
          </option>
        ))}
    </select>
  );
}

/** What the form sends: only choices that still apply; undefined for one agent. */
export function delegateBody(
  value: Delegation | null,
  tasks: Task[],
  limit: string,
): Delegation | undefined {
  const work = value && assignable(tasks);
  if (!work || 'problem' in work) return undefined;
  const last = work.sections.findIndex((section) => section.heading === limit);
  return current(value, limit ? work.sections.slice(0, last + 1) : work.sections);
}

const PAUSES = {
  unfinished: 'The agent stopped with work left.',
  stopped: 'The turn was stopped.',
  failed: 'The agent failed.',
  restarted: 'The dashboard was stopped while the agent worked.',
  unclear: 'The next tasks cannot be told: check the numbers and headings in the tasks file.',
};

/** The part of a delegated request: its lane, what it does, and the progress of the whole. */
export function DelegatedLine({ request }: { request: AgentRequest }) {
  const lanes = useLanes();
  const agents = useAgentChoice();
  const { delegated, state, pause } = request;
  if (!delegated) return null;
  const { part, left, completed, total } = delegated;
  return (
    <>
      <p class="flex flex-wrap gap-x-2 text-text-muted">
        {part && (
          <span>
            {state === 'queued' ? 'Next: ' : ''}
            <span class="text-text">{laneWithModel(part.lane, lanes, agents, part.model)}</span>
            {`, ${partText(part)}`}
          </span>
        )}
        <span>
          {part && '· '}
          {completed} of {total} tasks done
        </span>
      </p>
      {state === 'paused' && pause && (
        <p>
          {PAUSES[pause]}
          {left && left.length > 0 && ` Still open: ${left.join(', ')}.`}
        </p>
      )}
    </>
  );
}

/** "section 2. Server and tasks 3.1, 3.2" */
export function partText({ sections, tasks }: { sections: string[]; tasks: string[] }): string {
  const named = (word: string, items: string[], separator: string) =>
    items.length > 0 ? [`${word}${items.length > 1 ? 's' : ''} ${items.join(separator)}`] : [];
  return [...named('section', sections, '; '), ...named('task', tasks, ', ')].join(' and ');
}
