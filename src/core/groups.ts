import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMap, isScalar, isSeq, LineCounter, parseDocument, type Node } from 'yaml';
import type { ChangeModel } from './project.js';
import { OPENSPEC_DIR } from './root.js';
import { derivePhase, type Phase } from './phase.js';
import type { ReaderWarning } from './warnings.js';

/*
 * Change groups: the optional `openspec/.stargaze/groups.yaml` file, written by people or
 * agents and only read here. Bad content never stops the dashboard: each problem becomes a
 * warning naming its line, and every valid group is kept. Unknown keys are ignored.
 */

export const GROUPS_FILE = `${OPENSPEC_DIR}/.stargaze/groups.yaml`;

/** A group as the file defines it. */
export interface GroupDefinition {
  id: string;
  title: string;
  description: string | null;
  /** Change names in the order listed, without duplicates. */
  changes: string[];
}

export interface LoadedGroups {
  /** False when the project has no groups file. */
  exists: boolean;
  groups: GroupDefinition[];
  warnings: ReaderWarning[];
}

export function loadGroups(root: string): LoadedGroups {
  let text: string;
  try {
    text = readFileSync(join(root, ...GROUPS_FILE.split('/')), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { exists: false, groups: [], warnings: [] };
    }
    return {
      exists: true,
      groups: [],
      warnings: [warn(`Could not read file: ${(error as Error).message}`)],
    };
  }
  return { exists: true, ...parseGroups(text) };
}

function warn(message: string): ReaderWarning {
  return { path: GROUPS_FILE, message };
}

/** Groups and warnings from the file's text. */
export function parseGroups(text: string): {
  groups: GroupDefinition[];
  warnings: ReaderWarning[];
} {
  const lines = new LineCounter();
  const document = parseDocument(text, { lineCounter: lines });
  const [error] = document.errors;
  if (error) {
    const line = error.linePos?.[0]?.line;
    const where = line ? ` (line ${line})` : '';
    return {
      groups: [],
      warnings: [
        warn(`Invalid YAML${where}, so no groups are shown: ${error.message.split('\n')[0]}`),
      ],
    };
  }
  const contents = document.contents;
  if (contents === null) return { groups: [], warnings: [] };

  const at = (node: unknown): string => {
    const offset = (node as Node | undefined)?.range?.[0];
    return offset === undefined ? '' : ` (line ${lines.linePos(offset).line})`;
  };
  const list = isMap(contents) ? contents.get('groups', true) : undefined;
  if (!isSeq(list)) {
    return { groups: [], warnings: [warn(`Expected a "groups:" list${at(list ?? contents)}`)] };
  }

  const groups: GroupDefinition[] = [];
  const warnings: ReaderWarning[] = [];
  const seen = new Set<string>();
  list.items.forEach((item, index) => {
    const label = `Group ${index + 1}${at(item)}`;
    if (!isMap(item)) {
      warnings.push(warn(`${label} is not a mapping; it is skipped`));
      return;
    }
    const text = (key: string) => {
      const node = item.get(key, true);
      return isScalar(node) && typeof node.value === 'string' && node.value.trim() !== ''
        ? node.value.trim()
        : null;
    };
    const id = text('id');
    const title = text('title');
    if (!id || !title) {
      const missing = [!id && '"id"', !title && '"title"'].filter(Boolean).join(' and ');
      warnings.push(warn(`${label} has no ${missing}; it is skipped`));
      return;
    }
    if (seen.has(id)) {
      warnings.push(warn(`${label} repeats the id "${id}"; only the first group with it is shown`));
      return;
    }
    seen.add(id);

    const description = item.get('description', true);
    if (description !== undefined && description !== null && text('description') === null) {
      warnings.push(
        warn(`Group "${id}": "description" must be text${at(description)}; it is ignored`),
      );
    }

    const changes: string[] = [];
    const names = item.get('changes', true);
    if (names !== undefined && names !== null && !isSeq(names)) {
      warnings.push(
        warn(`Group "${id}": "changes" must be a list${at(names)}; the group has no changes`),
      );
    } else if (isSeq(names)) {
      for (const name of names.items) {
        const value = isScalar(name) && typeof name.value === 'string' ? name.value.trim() : '';
        if (value === '') {
          warnings.push(warn(`Group "${id}": a change name is not text${at(name)}; it is skipped`));
        } else if (!changes.includes(value)) {
          changes.push(value);
        }
      }
    }
    groups.push({ id, title, description: text('description'), changes });
  });
  return { groups, warnings };
}

/** A member's state: the change's phase, `archived`, or `planned` when it does not exist yet. */
export type MemberState = Phase | 'archived' | 'planned';

/** The phase of an active change; the server passes one that knows the review state. */
export type PhaseLookup = (change: ChangeLike) => Phase;

/** The phase from files alone, as if the change were never reviewed. */
export const phaseWithoutReview: PhaseLookup = (change) =>
  derivePhase(change.state, change.progress, 'none');

/** Members that count as done: ready to archive or archived. */
function isDone(state: MemberState): boolean {
  return state === 'ready-to-archive' || state === 'archived';
}

export interface GroupMember {
  /** The name as the groups file lists it. */
  name: string;
  state: MemberState;
  /** Id of the change it resolved to (the archive folder name for an archived one), or null when planned. */
  changeId: string | null;
  /** Task counts of the change; null when planned or when the change has no tasks. */
  progress: { completed: number; total: number } | null;
  /** Section of the change's current task, for active changes. */
  currentSection: string | null;
  /** The first member, in order, that is neither ready to archive nor archived. */
  current: boolean;
}

export interface ResolvedGroup extends GroupDefinition {
  members: GroupMember[];
  /** Members that are ready to archive or archived. */
  done: number;
  /** Combined task counts of the members that have tasks. */
  tasks: { completed: number; total: number };
  /** Name of the current member, or null when every member is done. */
  current: string | null;
}

type ChangeLike = Pick<
  ChangeModel,
  'id' | 'name' | 'archived' | 'archivedOn' | 'state' | 'progress' | 'currentTask'
>;

/**
 * Resolves each listed name to an active change with that name, else to an archived one
 * whose name without its date prefix matches (the latest archive date wins), else to a
 * planned change. Computes progress and the current member.
 */
export function resolveGroups(
  groups: readonly GroupDefinition[],
  project: { changes: readonly ChangeLike[]; archived: readonly ChangeLike[] },
  phaseOf: PhaseLookup = phaseWithoutReview,
): ResolvedGroup[] {
  const active = new Map(project.changes.map((change) => [change.id, change]));
  const archived = new Map<string, ChangeLike>();
  // Latest archive date first, so the first one seen for a name wins (undated ones last).
  const byDate = [...project.archived].sort((a, b) =>
    (b.archivedOn ?? '').localeCompare(a.archivedOn ?? ''),
  );
  for (const change of byDate) {
    if (!archived.has(change.name)) archived.set(change.name, change);
    if (!archived.has(change.id)) archived.set(change.id, change);
  }

  return groups.map((group) => {
    let current: string | null = null;
    const members = group.changes.map((name): GroupMember => {
      const change = active.get(name) ?? archived.get(name) ?? null;
      const state: MemberState = !change
        ? 'planned'
        : change.archived
          ? 'archived'
          : phaseOf(change);
      const isCurrent = current === null && !isDone(state);
      if (isCurrent) current = name;
      return {
        name,
        state,
        changeId: change?.id ?? null,
        progress:
          change && change.progress.total > 0
            ? { completed: change.progress.completed, total: change.progress.total }
            : null,
        currentSection: change && !change.archived ? (change.currentTask?.section ?? null) : null,
        current: isCurrent,
      };
    });
    return {
      ...group,
      members,
      done: members.filter((member) => isDone(member.state)).length,
      tasks: {
        completed: members.reduce((sum, member) => sum + (member.progress?.completed ?? 0), 0),
        total: members.reduce((sum, member) => sum + (member.progress?.total ?? 0), 0),
      },
      current,
    };
  });
}

/** Ids of the groups a change belongs to (by the change it resolved to), in file order. */
export function groupsOf(groups: readonly ResolvedGroup[], changeId: string): string[] {
  return groups
    .filter((group) => group.members.some((member) => member.changeId === changeId))
    .map((group) => group.id);
}

/** What `GET /api/groups` sends. */
export interface GroupsOverview {
  /** False when the project has no groups file. */
  exists: boolean;
  groups: ResolvedGroup[];
  warnings: ReaderWarning[];
}

/** Reads the groups file and resolves it against the project. Never throws for bad content. */
export function readGroups(
  root: string,
  project: { changes: readonly ChangeLike[]; archived: readonly ChangeLike[] },
  phaseOf?: PhaseLookup,
): GroupsOverview {
  const loaded = loadGroups(root);
  return {
    exists: loaded.exists,
    groups: resolveGroups(loaded.groups, project, phaseOf),
    warnings: loaded.warnings,
  };
}
