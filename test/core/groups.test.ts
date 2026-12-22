import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  groupsOf,
  loadGroups,
  resolveGroups,
  type GroupDefinition,
} from '../../src/core/groups.js';
import { derivePhase } from '../../src/core/phase.js';
import { readProject, type ChangeModel } from '../../src/core/project.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const NO_USER_DIR = join(FIXTURES, 'empty', 'openspec', 'specs');

describe('the groups fixture', () => {
  const root = join(FIXTURES, 'groups');
  const project = readProject(root, { userDir: NO_USER_DIR });
  const [v1, accounts] = resolveGroups(loadGroups(root).groups, project);

  test('spec scenario: one group defined, with its members in file order', () => {
    expect(v1!.title).toBe('Stargaze v1');
    expect(v1!.members.map((member) => member.name)).toEqual([
      'add-signup',
      'add-login',
      'add-search',
    ]);
  });

  test('spec scenario: an archived member resolves to its latest archive', () => {
    expect(v1!.members[0]).toEqual({
      name: 'add-signup',
      state: 'archived',
      changeId: '2026-11-02-add-signup',
      progress: { completed: 10, total: 10 },
      currentSection: null,
      current: false,
    });
  });

  test('spec scenario: a planned member has no tasks and no change', () => {
    expect(v1!.members[2]).toEqual({
      name: 'add-search',
      state: 'planned',
      changeId: null,
      progress: null,
      currentSection: null,
      current: false,
    });
  });

  test('spec scenario: mixed members give 1 of 3 done and 12/18 tasks', () => {
    expect(v1!.done).toBe(1);
    expect(v1!.members).toHaveLength(3);
    expect(v1!.tasks).toEqual({ completed: 12, total: 18 });
  });

  test('spec scenario: the first member neither ready to archive nor archived is current', () => {
    expect(v1!.current).toBe('add-login');
    expect(v1!.members[1]).toMatchObject({
      state: 'applying',
      changeId: 'add-login',
      progress: { completed: 2, total: 8 },
      currentSection: '1. Login',
      current: true,
    });
    expect(v1!.members.filter((member) => member.current)).toHaveLength(1);
    // A ready-to-archive member is done and never current.
    expect(accounts!.members.map((member) => [member.name, member.state, member.current])).toEqual([
      ['add-login', 'applying', true],
      ['add-profile', 'ready-to-archive', false],
    ]);
    expect([accounts!.done, accounts!.tasks]).toEqual([1, { completed: 5, total: 11 }]);
  });

  test('a change in two groups belongs to both; an older archive of a member belongs to none', () => {
    const groups = [v1!, accounts!];
    expect(groupsOf(groups, 'add-login')).toEqual(['v1', 'accounts']);
    expect(groupsOf(groups, 'add-profile')).toEqual(['accounts']);
    expect(groupsOf(groups, '2026-11-02-add-signup')).toEqual(['v1']);
    expect(groupsOf(groups, '2026-10-01-add-signup')).toEqual([]);
  });
});

/** Just enough of a change for resolution. */
function change(id: string, overrides: Partial<ChangeModel> = {}): ChangeModel {
  return {
    id,
    name: id,
    archived: false,
    archivedOn: null,
    state: 'planning',
    progress: { completed: 0, total: 0, inProgress: 0 },
    currentTask: null,
    ...overrides,
  } as ChangeModel;
}
const group = (changes: string[]): GroupDefinition => ({
  id: 'g',
  title: 'G',
  description: null,
  changes,
});

test('an active change wins over an archived one with the same name; a dated name picks that archive', () => {
  const project = {
    changes: [change('add-a', { state: 'ready' })],
    archived: [
      change('2026-01-01-add-a', { name: 'add-a', archived: true, archivedOn: '2026-01-01' }),
      change('2026-02-01-add-b', { name: 'add-b', archived: true, archivedOn: '2026-02-01' }),
      change('2026-03-01-add-b', { name: 'add-b', archived: true, archivedOn: '2026-03-01' }),
      change('add-b', { name: 'add-b', archived: true, archivedOn: null }),
    ],
  };
  const [resolved] = resolveGroups([group(['add-a', 'add-b', '2026-02-01-add-b'])], project);
  expect(resolved!.members.map((member) => [member.state, member.changeId])).toEqual([
    ['in-review', 'add-a'],
    ['archived', '2026-03-01-add-b'],
    ['archived', '2026-02-01-add-b'],
  ]);
});

test('members without tasks count as members but add no tasks; a finished group has no current change', () => {
  const project = {
    changes: [
      change('add-a', { state: 'complete', progress: { completed: 3, total: 3, inProgress: 0 } }),
    ],
    archived: [
      change('2026-01-01-add-b', { name: 'add-b', archived: true, archivedOn: '2026-01-01' }),
    ],
  };
  const [resolved] = resolveGroups([group(['add-a', 'add-b'])], project);
  expect(resolved).toMatchObject({ done: 2, tasks: { completed: 3, total: 3 }, current: null });
  expect(resolved!.members[1]!.progress).toBeNull();
  expect(resolveGroups([group([])], project)[0]).toMatchObject({
    members: [],
    done: 0,
    current: null,
  });
});

test('member states use the phase lookup; ready to archive counts as done and not current', () => {
  const project = {
    changes: [
      change('add-a', { state: 'complete', progress: { completed: 10, total: 10, inProgress: 0 } }),
      change('add-b', { state: 'ready', progress: { completed: 0, total: 8, inProgress: 0 } }),
      change('add-c', { state: 'ready', progress: { completed: 0, total: 3, inProgress: 0 } }),
    ],
    archived: [
      change('2026-01-01-add-z', { name: 'add-z', archived: true, archivedOn: '2026-01-01' }),
    ],
  };
  const reviews: Record<string, 'approved' | 'none'> = { 'add-b': 'approved' };
  const [resolved] = resolveGroups(
    [group(['add-z', 'add-a', 'add-b', 'add-c', 'add-d'])],
    project,
    (member) => derivePhase(member.state, member.progress, reviews[member.id] ?? 'none'),
  );
  expect(resolved!.members.map((member) => [member.name, member.state, member.current])).toEqual([
    ['add-z', 'archived', false],
    ['add-a', 'ready-to-archive', false],
    ['add-b', 'approved', true],
    ['add-c', 'in-review', false],
    ['add-d', 'planned', false],
  ]);
  expect(resolved).toMatchObject({ done: 2, current: 'add-b' });
});

test('planned members count as not done, and the first one can be current', () => {
  const [resolved] = resolveGroups([group(['add-x', 'add-y'])], { changes: [], archived: [] });
  expect(resolved).toMatchObject({ done: 0, current: 'add-x', tasks: { completed: 0, total: 0 } });
});
