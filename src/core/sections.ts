import type { Task } from './tasks.js';

export interface SectionProgress {
  /** Tasks file the section belongs to, relative to the change folder. */
  file: string;
  /** Text of the `##` heading, or null for the tasks before the first heading. */
  heading: string | null;
  completed: number;
  total: number;
  /** At least one task in the section is marked in progress (`[~]` or `[-]`). */
  inProgress: boolean;
  /** Every task in the section is complete. */
  complete: boolean;
}

/**
 * Groups tasks by their `##` section, in file order. Tasks before the first heading
 * form an unnamed section, which therefore comes first. Sections without any task
 * (such as a plain "Workflow follow-up" list) are not included.
 */
export function sectionProgress(tasks: Task[]): SectionProgress[] {
  const sections: SectionProgress[] = [];
  let last: SectionProgress | undefined;
  for (const task of tasks) {
    if (!last || last.file !== task.file || last.heading !== task.section) {
      last = {
        file: task.file,
        heading: task.section,
        completed: 0,
        total: 0,
        inProgress: false,
        complete: false,
      };
      sections.push(last);
    }
    last.total += 1;
    if (task.done) last.completed += 1;
    if (task.inProgress) last.inProgress = true;
    last.complete = last.completed === last.total;
  }
  return sections;
}
