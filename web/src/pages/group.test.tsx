// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/preact';
import { afterEach, expect, test } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type { Group, GroupMember } from '../api/types';
import { GroupPage } from './group';

function member(name: string, overrides: Partial<GroupMember> = {}): GroupMember {
  return {
    name,
    state: 'planned',
    changeId: null,
    progress: null,
    currentSection: null,
    current: false,
    ...overrides,
  };
}

/** The groups fixture's v1 as `/api/groups/v1` sends it, plus an approved member without tasks. */
const V1: Group = {
  id: 'v1',
  title: 'Stargaze v1',
  description: 'First public version',
  changes: ['add-signup', 'add-login', 'add-export', 'add-search'],
  members: [
    member('add-signup', {
      state: 'archived',
      changeId: '2026-11-02-add-signup',
      progress: { completed: 10, total: 10 },
    }),
    member('add-login', {
      state: 'applying',
      changeId: 'add-login',
      progress: { completed: 2, total: 8 },
      currentSection: '1. Login',
      current: true,
    }),
    member('add-export', { state: 'approved', changeId: 'add-export' }),
    member('add-search'),
  ],
  done: 1,
  tasks: { completed: 12, total: 18 },
  current: 'add-login',
};

function renderGroup(id: string, respond: (path: string) => unknown) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) => {
      const body = respond(path);
      if (body instanceof Error) throw body;
      return body;
    },
  });
  return render(
    <LiveContext.Provider value={live}>
      <GroupPage id={id} />
    </LiveContext.Provider>,
  );
}

afterEach(cleanup);

test('spec scenario: the group page lists members in file order with state, task progress and links', async () => {
  const paths: string[] = [];
  renderGroup('v1', (path) => {
    paths.push(path);
    return V1;
  });
  expect(await screen.findByRole('heading', { level: 1, name: 'Stargaze v1' })).toBeTruthy();
  expect(paths).toEqual(['/api/groups/v1']);
  expect(screen.getByText('First public version')).toBeTruthy();
  expect(document.querySelector('[data-group-progress]')!.textContent).toBe(
    '1 of 4 changes done · Current: add-login',
  );
  expect(
    screen.getByRole('progressbar', { name: 'Stargaze v1 tasks' }).getAttribute('aria-valuenow'),
  ).toBe('66');

  const rows = [...document.querySelectorAll<HTMLElement>('[data-member]')];
  expect(rows.map((row) => row.dataset.member)).toEqual([
    'add-signup',
    'add-login',
    'add-export',
    'add-search',
  ]);
  const [signup, login, exporting, search] = rows as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ];

  // Archived: badge, tasks, link to its history page.
  expect(signup.textContent).toContain('Archived');
  expect(within(signup).getByRole('link', { name: 'add-signup' }).getAttribute('href')).toMatch(
    /\/history\/2026-11-02-add-signup$/,
  );
  expect(within(signup).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  expect(signup.textContent).toContain('10/10');

  // Active and current: badge, current section, tasks, link.
  expect(login.getAttribute('aria-current')).toBe('step');
  expect(login.textContent).toContain('Applying');
  expect(login.textContent).toContain('Current');
  expect(within(login).getByTitle('Current section').textContent).toBe('1. Login');
  expect(login.textContent).toContain('2/8');
  expect(within(login).getByRole('link', { name: 'add-login' }).getAttribute('href')).toMatch(
    /\/changes\/add-login$/,
  );

  // Active without tasks.
  expect(exporting.textContent).toContain('Approved');
  expect(exporting.textContent).toContain('No tasks');
  expect(exporting.getAttribute('aria-current')).toBeNull();

  // Planned: badge, no tasks, no link.
  expect(search.textContent).toContain('Planned');
  expect(search.textContent).toContain('Not created yet');
  expect(within(search).queryByRole('link')).toBeNull();
  expect(within(search).queryByRole('progressbar')).toBeNull();
});

test('a finished group says so; an empty one says it lists nothing', async () => {
  renderGroup('done', () => ({
    ...V1,
    id: 'done',
    title: 'Done',
    description: null,
    members: [V1.members[0]!],
    done: 1,
    tasks: { completed: 10, total: 10 },
    current: null,
  }));
  await screen.findByRole('heading', { level: 1, name: 'Done' });
  expect(document.querySelector('[data-group-progress]')!.textContent).toBe(
    '1 of 1 change done · All changes done',
  );
  cleanup();

  renderGroup('empty', () => ({
    ...V1,
    members: [],
    done: 0,
    tasks: { completed: 0, total: 0 },
    current: null,
  }));
  expect(await screen.findByText('This group lists no changes yet.')).toBeTruthy();
});

test('an unknown group shows the error and a way back', async () => {
  renderGroup('nope', () => new Error('No group named "nope"'));
  expect(await screen.findByText('Could not load this group: No group named "nope"')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Back to changes' })).toBeTruthy();
});
