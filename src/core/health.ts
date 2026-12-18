import type { ChangeModel, ProjectModel } from './project.js';

/*
 * Project health (add-practice-guidance D1): practice problems that can be seen in the model
 * the reader already builds, so finding them costs no tokens and no extra file reads. Each
 * problem carries a fix: a request for the agent, or a page to open.
 */

export const LONG_CONTEXT_CHARS = 2_000;
export const STALE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export type HealthCheck =
  'steering' | 'long-context' | 'spec-purpose' | 'no-tasks' | 'stale' | 'overlap';

export type HealthFix =
  | {
      type: 'request';
      label: string;
      request: { kind: 'other' | 'revise' | 'explore'; change: string | null; text: string };
    }
  | { type: 'link'; label: string; href: string };

export interface HealthProblem {
  /** Stable for the same problem across reads. */
  id: string;
  check: HealthCheck;
  message: string;
  /** Why it matters, in one sentence. */
  why: string;
  fix: HealthFix;
}

export function healthProblems(model: ProjectModel, now: Date = new Date()): HealthProblem[] {
  const problems: HealthProblem[] = [];

  if (!model.context) {
    problems.push({
      id: 'steering',
      check: 'steering',
      message: 'The project has no steering.',
      why: 'Every change is planned against the context in openspec/config.yaml; without it, the agent guesses your constraints.',
      fix: { type: 'link', label: 'Set up the steering', href: '/onboarding' },
    });
  } else if (model.context.length > LONG_CONTEXT_CHARS) {
    problems.push({
      id: 'long-context',
      check: 'long-context',
      message: `The project context is ${model.context.length.toLocaleString('en-US')} characters long.`,
      why: 'It is sent with every artifact instruction, so every proposal, spec, design and task list pays for it in tokens.',
      fix: {
        type: 'request',
        label: 'Ask the agent to shorten it',
        request: {
          kind: 'other',
          change: null,
          text:
            'Shorten the `context` in openspec/config.yaml to the constraints an agent cannot infer ' +
            'from the code. Keep every constraint; move anything else (feature lists, documentation) out of it.',
        },
      },
    });
  }

  for (const spec of model.specs) {
    if (!/^TBD\b/i.test(spec.purpose.trim())) continue;
    problems.push({
      id: `spec-purpose:${spec.id}`,
      check: 'spec-purpose',
      message: `The spec ${spec.id} has no purpose.`,
      why: 'The purpose tells readers and agents what the capability is for.',
      fix: {
        type: 'request',
        label: 'Ask the agent to write it',
        request: {
          kind: 'other',
          change: null,
          text: `Write the Purpose of ${spec.path}: one or two sentences on what the capability is for, from its requirements. Change nothing else.`,
        },
      },
    });
  }

  for (const change of model.changes) {
    const tasksWritten = change.artifacts.some(
      (artifact) => artifact.id === 'tasks' && artifact.status === 'done',
    );
    if (tasksWritten && change.progress.total === 0) {
      problems.push({
        id: `no-tasks:${change.id}`,
        check: 'no-tasks',
        message: `The change ${change.id} has no tasks.`,
        why: 'Its task list has no checkboxes, so it cannot be implemented or tracked.',
        fix: {
          type: 'request',
          label: 'Ask the agent to write them',
          request: {
            kind: 'revise',
            change: change.id,
            text: 'Write the tasks for this change from its specs and design, as checkboxes.',
          },
        },
      });
    }
  }

  for (const change of model.changes) {
    const days = Math.floor((now.getTime() - Date.parse(change.lastModified)) / DAY_MS);
    if (days < STALE_DAYS) continue;
    problems.push({
      id: `stale:${change.id}`,
      check: 'stale',
      message: `The change ${change.id} has been unchanged for ${days} days.`,
      why: 'A parked change drifts from the specs that other changes archive meanwhile.',
      fix: {
        type: 'request',
        label: 'Ask where it stands',
        request: {
          kind: 'explore',
          change: change.id,
          text: 'Where does this change stand? Say what is left, and whether it still fits the current specs.',
        },
      },
    });
  }

  problems.push(...overlaps(model.changes));
  return problems;
}

/** Requirements a change replaces or removes on archive, by capability. */
function changed(change: ChangeModel): Map<string, Set<string>> {
  const byCapability = new Map<string, Set<string>>();
  for (const delta of change.deltas) {
    const names = [
      ...delta.modified.map((requirement) => requirement.name),
      ...delta.removed,
      ...delta.renamed.map((rename) => rename.from),
    ];
    if (names.length > 0) byCapability.set(delta.id, new Set(names));
  }
  return byCapability;
}

/** Two active changes that replace or remove the same requirement conflict on archive. */
function overlaps(changes: ChangeModel[]): HealthProblem[] {
  const problems: HealthProblem[] = [];
  const all = changes.map((change) => ({ id: change.id, changed: changed(change) }));
  all.sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i]!, all[j]!];
      for (const [capability, names] of a.changed) {
        for (const name of b.changed.get(capability) ?? []) {
          if (!names.has(name)) continue;
          problems.push({
            id: `overlap:${a.id}:${b.id}:${capability}:${name}`,
            check: 'overlap',
            message: `${a.id} and ${b.id} both change the requirement "${name}" of ${capability}.`,
            why: 'Archiving one replaces the requirement, so the other one no longer applies cleanly.',
            fix: {
              type: 'request',
              label: 'Ask how to resolve it',
              request: {
                kind: 'explore',
                change: null,
                text: `The changes ${a.id} and ${b.id} both change the requirement "${name}" of the spec ${capability}. Suggest how to order or combine them so both archive cleanly.`,
              },
            },
          });
        }
      }
    }
  }
  return problems;
}
