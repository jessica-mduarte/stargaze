/*
 * Who does what in a delegated implement request (add-task-delegation D2): from the tasks as they
 * are now and the lanes the user chose, the parts still to run. Nothing here is stored, so an
 * edited tasks file needs no reconciling. The page uses this module too, for the Implement form:
 * keep it free of imports.
 */

/** What this module needs of a task (src/core/tasks.ts). */
export interface PlannedTask {
  file: string;
  id: string | null;
  text: string;
  level: number;
  section: string | null;
  done: boolean;
}

/** The user's choices, by lane id. A task's lane wins over its section's, and that over `lane`. */
export interface Delegation {
  lane: string;
  /** By section heading. */
  sections?: Record<string, string>;
  /** By the number of a top-level task. */
  tasks?: Record<string, string>;
}

/** The work of one message to one lane. */
export interface Part {
  lane: string;
  /** The sections it has all the unfinished tasks of, by heading. */
  sections: string[];
  /** The numbers of its other tasks. */
  tasks: string[];
  /** The numbers of the tasks in `sections`. */
  within: string[];
}

/** A part as worked out now; `unclear` are its tasks that cannot be named to an agent. */
export interface PlannedPart extends Part {
  unclear: string[];
}

/** A top-level task with its sub-tasks: they are always done by the same lane. */
interface Unit {
  /** Its number, or null when it has none or another task has the same. */
  number: string | null;
  label: string;
  group: Group;
  done: boolean;
}

/** The tasks under one heading. */
interface Group {
  file: string;
  heading: string | null;
  /** No other group has the same heading, so an agent can be told to do this one. */
  unique: boolean;
  tasks: PlannedTask[];
  units: Unit[];
}

function groupsOf(tasks: readonly PlannedTask[]): Group[] {
  const numbers = new Map<string, number>();
  for (const { id } of tasks) if (id !== null) numbers.set(id, (numbers.get(id) ?? 0) + 1);
  const groups: Group[] = [];
  for (const task of tasks) {
    let group = groups.at(-1);
    if (!group || group.file !== task.file || group.heading !== task.section) {
      group = { file: task.file, heading: task.section, unique: false, tasks: [], units: [] };
      groups.push(group);
    }
    group.tasks.push(task);
    const parent = task.level > 0 ? group.units.at(-1) : undefined;
    if (parent) {
      parent.done &&= task.done;
      continue;
    }
    group.units.push({
      number: task.id !== null && numbers.get(task.id) === 1 ? task.id : null,
      label: task.id ?? task.text,
      group,
      done: task.done,
    });
  }
  for (const group of groups) {
    group.unique =
      group.heading !== null && groups.filter((g) => g.heading === group.heading).length === 1;
  }
  return groups;
}

/** The groups up to and including the section `limit`; none once that section is gone. */
function covered(groups: Group[], limit: string | undefined): Group[] {
  if (limit === undefined) return groups;
  return groups.slice(0, groups.findIndex((group) => group.heading === limit) + 1);
}

const own = (map: Record<string, string> | undefined, key: string | null) =>
  key !== null && map && Object.hasOwn(map, key) ? map[key] : undefined;

const open = (units: Unit[]) => units.filter((unit) => !unit.done);

/** The parts still to run, in order; the first one is next, and none means nothing is left. */
export function partsOf(
  tasks: readonly PlannedTask[],
  delegate: Delegation,
  limit?: string,
): PlannedPart[] {
  const runs: { lane: string; units: Unit[] }[] = [];
  for (const unit of open(covered(groupsOf(tasks), limit).flatMap((group) => group.units))) {
    const lane =
      own(delegate.tasks, unit.number) ??
      own(delegate.sections, unit.group.heading) ??
      delegate.lane;
    const last = runs.at(-1);
    if (last?.lane === lane) last.units.push(unit);
    else runs.push({ lane, units: [unit] });
  }
  return runs.map(({ lane, units }) => {
    const part: PlannedPart = { lane, sections: [], tasks: [], within: [], unclear: [] };
    for (const group of new Set(units.map((unit) => unit.group))) {
      const mine = units.filter((unit) => unit.group === group);
      const whole = group.unique && mine.length === open(group.units).length;
      if (whole) part.sections.push(group.heading!);
      for (const { number, label } of mine) {
        if (number !== null) (whole ? part.within : part.tasks).push(number);
        else if (!whole) part.unclear.push(label);
      }
    }
    return part;
  });
}

/**
 * What a part that was sent still has open, as numbers or, for a task without one, its text. A
 * task that is gone counts as finished. A task without a number cannot be told from one added
 * since, so each open one in the part's sections counts.
 */
export function leftOf(tasks: readonly PlannedTask[], part: Part): string[] {
  const numbers = new Set([...part.tasks, ...part.within]);
  return groupsOf(tasks).flatMap((group) =>
    open(group.units)
      .filter(({ number }) =>
        number !== null
          ? numbers.has(number)
          : group.heading !== null && part.sections.includes(group.heading),
      )
      .map((unit) => unit.label),
  );
}

/** The unfinished tasks up to `limit`, as numbers or, for a task without one, its text. */
export function openUpTo(tasks: readonly PlannedTask[], limit?: string): string[] {
  return covered(groupsOf(tasks), limit)
    .flatMap((group) => open(group.units))
    .map((unit) => unit.label);
}

/** How many of the tasks up to `limit` are done, counted as everywhere else in Stargaze. */
export function delegatedProgress(tasks: readonly PlannedTask[], limit?: string) {
  const counted = covered(groupsOf(tasks), limit).flatMap((group) => group.tasks);
  return { completed: counted.filter((task) => task.done).length, total: counted.length };
}

/** A section with unfinished work, as the Implement form offers it. */
export interface AssignableSection {
  heading: string | null;
  /** The section can be given to a lane. */
  assignable: boolean;
  /** Its unfinished tasks that can be given to a lane one by one, by number. */
  tasks: { number: string; text: string }[];
}

/** What can be given to a lane, or why the change cannot be delegated. */
export function assignable(
  tasks: readonly PlannedTask[],
): { sections: AssignableSection[] } | { problem: string } {
  const groups = groupsOf(tasks).filter((group) => open(group.units).length > 0);
  if (groups.length === 0) return { problem: 'No task is left to do.' };
  const unnamed = groups
    .filter((group) => !group.unique)
    .flatMap((group) => open(group.units))
    .find((unit) => unit.number === null);
  if (unnamed) {
    return {
      problem: `Task "${unnamed.label}" needs a number or a section of its own, unique in the change.`,
    };
  }
  const texts = new Map(tasks.map((task) => [task.id, task.text]));
  return {
    sections: groups.map((group) => ({
      heading: group.heading,
      assignable: group.unique,
      tasks: group.units.every((unit) => unit.number !== null)
        ? open(group.units).map(({ number }) => ({ number: number!, text: texts.get(number)! }))
        : [],
    })),
  };
}
