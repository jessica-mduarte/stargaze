// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, expect, test } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type {
  ActiveChangeListItem,
  ArtifactStatus,
  ChangeState,
  GroupsResponse,
  ProjectResponse,
} from '../api/types';
import { HomePage, impactSize } from './home';

function artifacts(status: ArtifactStatus['status'] = 'done'): ArtifactStatus[] {
  return ['proposal', 'specs', 'design', 'tasks'].map((id) => ({
    id,
    generates: `${id}.md`,
    status,
    requires: [],
    missing: [],
  }));
}

function change(
  id: string,
  state: ChangeState,
  completed: number,
  total: number,
  overrides: Partial<ActiveChangeListItem> = {},
): ActiveChangeListItem {
  return {
    id,
    name: id,
    archived: false,
    archivedOn: null,
    path: `openspec/changes/${id}`,
    lastModified: '2026-12-01T00:00:00.000Z',
    schema: { name: 'spec-driven', from: 'default', source: 'builtin' },
    artifacts: artifacts(),
    state,
    progress: { completed, total, inProgress: 0 },
    sections: [],
    currentTask: null,
    warnings: [],
    currentSection: null,
    review: 'none',
    reviewRequest: null,
    groups: [],
    impact: { specs: 0, added: 0, modified: 0, removed: 0, renamed: 0 },
    ...overrides,
  };
}

function project(changes: ActiveChangeListItem[], overrides: Partial<ProjectResponse> = {}) {
  const activeByState = { planning: 0, ready: 0, 'in-progress': 0, complete: 0 };
  for (const item of changes) activeByState[item.state] += 1;
  return {
    name: 'sample',
    store: null,
    steering: true,
    summary: {
      activeByState,
      tasks: {
        completed: changes.reduce((sum, item) => sum + item.progress.completed, 0),
        total: changes.reduce((sum, item) => sum + item.progress.total, 0),
      },
      specs: 2,
      requirements: 7,
      archived: 5,
    },
    changes,
    warnings: [],
    ...overrides,
  } satisfies ProjectResponse;
}

/** Three active changes, as in the "Open the home page" scenario. */
const populated = project(
  [
    change('add-login', 'in-progress', 4, 10, {
      currentSection: '2. Server',
      warnings: [{ path: 'openspec/changes/add-login/tasks.md', message: 'Odd checkbox' }],
    }),
    change('add-export', 'in-progress', 1, 6),
    change('add-search', 'planning', 0, 0, {
      artifacts: [
        ...artifacts('done').slice(0, 2),
        { id: 'design', generates: 'design.md', status: 'ready', requires: [], missing: [] },
        {
          id: 'tasks',
          generates: 'tasks.md',
          status: 'blocked',
          requires: ['design'],
          missing: ['design'],
        },
      ],
    }),
  ],
  { warnings: [{ path: 'openspec/config.yaml', message: 'Unknown key "foo"' }] },
);

const NO_GROUPS: GroupsResponse = { exists: false, groups: [], warnings: [] };

function renderHome(response: ProjectResponse, groups: GroupsResponse = NO_GROUPS) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) =>
      path === '/api/groups' ? groups : path === '/api/requests' ? { requests: [] } : response,
  });
  return render(
    <LiveContext.Provider value={live}>
      <HomePage />
    </LiveContext.Provider>,
  );
}

const rowNames = () =>
  [...document.querySelectorAll('[data-change]')].map((row) => row.getAttribute('data-change'));

afterEach(cleanup);

test('spec scenario: the summary line shows counts and combined task completion', async () => {
  renderHome(populated);
  const summary = await screen.findByLabelText('Project summary');
  // 5 of 16 tasks across the active changes.
  expect(summary.textContent).toBe(
    '3 active changes · 5 of 16 tasks done (31%) · 2 specs with 7 requirements · 5 archived',
  );
  // Counts by state sit in the block headings.
  expect(screen.getByRole('region', { name: 'In progress 2' })).toBeTruthy();
  expect(screen.getByRole('region', { name: 'Planning 1' })).toBeTruthy();
});

test('spec scenario: changes are grouped in state blocks, in progress first', async () => {
  renderHome(
    project([
      change('add-done', 'complete', 3, 3),
      change('add-plan', 'planning', 0, 0),
      change('add-run', 'in-progress', 1, 2),
      change('add-ready', 'ready', 0, 5),
    ]),
  );
  await screen.findByLabelText('Active changes');
  const blocks = [...document.querySelectorAll('section[aria-labelledby^="block-"]')];
  expect(blocks.map((block) => block.getAttribute('aria-labelledby'))).toEqual([
    'block-in-progress',
    'block-ready',
    'block-planning',
    'block-complete',
  ]);
  expect(rowNames()).toEqual(['add-run', 'add-ready', 'add-plan', 'add-done']);
  const headers = within(blocks[0] as HTMLElement).getAllByRole('columnheader');
  expect(headers.map((header) => header.textContent)).toEqual([
    'Change',
    'Now working on',
    'Tasks',
    'Impact on specs',
    'Documents',
  ]);
});

test('spec scenario: an in-progress row shows its section, 4/10, a 40% bar and 4 of 4 written', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  expect(rowNames()).toEqual(['add-login', 'add-export', 'add-search']);

  const row = within(document.querySelector('[data-change="add-login"]') as HTMLElement);
  expect(row.getByRole('link', { name: 'add-login' }).getAttribute('href')).toContain(
    '/changes/add-login',
  );
  expect(row.getByText('2. Server')).toBeTruthy();
  expect(row.getByText('4/10')).toBeTruthy();
  expect(row.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
  expect(row.getByText('4 of 4 written')).toBeTruthy();
});

test('spec scenario: a blocked artifact is named as waiting', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  const row = within(document.querySelector('[data-change="add-search"]') as HTMLElement);
  expect(row.getByText('No tasks')).toBeTruthy();
  expect(row.getByText('2 of 4 written')).toBeTruthy();
  expect(row.getByText('Waiting: tasks')).toBeTruthy();
});

test('spec scenario: spec impact shows a size, marks and a detail line', async () => {
  renderHome(
    project([
      change('add-login', 'in-progress', 0, 1, {
        impact: { specs: 1, added: 3, modified: 2, removed: 0, renamed: 0 },
      }),
      change('add-docs', 'in-progress', 0, 1),
    ]),
  );
  await screen.findByLabelText('Active changes');
  const login = document.querySelector('[data-change="add-login"]') as HTMLElement;
  expect(within(login).getByText('Medium')).toBeTruthy();
  expect(login.textContent).toContain('▮▮▯');
  expect(within(login).getByText('3 added, 2 changed in 1 spec')).toBeTruthy();
  const docs = document.querySelector('[data-change="add-docs"]') as HTMLElement;
  expect(within(docs).getByText('None')).toBeTruthy();
  expect(docs.textContent).toContain('▯▯▯');
  expect(within(docs).getByText('No spec changes')).toBeTruthy();
});

test('impact sizes follow the thresholds', () => {
  const size = (touched: number) =>
    impactSize({ specs: 1, added: touched, modified: 0, removed: 0, renamed: 0 });
  expect([0, 1, 3, 4, 9, 10, 25].map(size)).toEqual([
    'none',
    'small',
    'small',
    'medium',
    'medium',
    'large',
    'large',
  ]);
  expect(impactSize({ specs: 2, added: 1, modified: 1, removed: 1, renamed: 1 })).toBe('medium');
});

test('spec scenario: change warnings are collapsed behind a problems button; project warnings are listed', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  expect(screen.getAllByRole('list', { name: 'Warnings' })).toHaveLength(1);
  expect(screen.getByRole('list', { name: 'Warnings' }).textContent).toContain('Unknown key "foo"');

  const row = within(document.querySelector('[data-change="add-login"]') as HTMLElement);
  const button = row.getByRole('button', { name: '⚠ 1 problem' });
  expect(button.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  const lists = screen.getAllByRole('list', { name: 'Warnings' });
  expect(lists).toHaveLength(2);
  expect(lists[1]!.textContent).toContain('Odd checkbox');

  const other = document.querySelector('[data-change="add-export"]') as HTMLElement;
  expect(within(other).queryByRole('button', { name: /problem/ })).toBeNull();
});

test('spec scenario: the name filter keeps the state blocks', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  const input = screen.getByRole('searchbox', { name: 'Filter by name' });

  fireEvent.input(input, { target: { value: 'EXP' } });
  expect(rowNames()).toEqual(['add-export']);
  expect(screen.getByRole('region', { name: 'In progress 1' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: /^Planning/ })).toBeNull();

  fireEvent.input(input, { target: { value: 'nothing' } });
  expect(rowNames()).toEqual([]);
  expect(screen.getByText('No changes match this filter.')).toBeTruthy();
});

test('spec scenario: a new project explains how to create a first change', async () => {
  renderHome(
    project([], {
      summary: {
        activeByState: { planning: 0, ready: 0, 'in-progress': 0, complete: 0 },
        tasks: { completed: 0, total: 0 },
        specs: 0,
        requirements: 0,
        archived: 0,
      },
    }),
  );
  const guidance = await screen.findByRole('region', { name: 'Getting started' });
  expect(within(guidance).getByRole('heading', { name: 'No changes yet' })).toBeTruthy();
  expect(guidance.textContent).toContain('openspec new change');
  expect(screen.queryByLabelText('Active changes')).toBeNull();
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.getByLabelText('Project summary').textContent).toContain('no tasks yet');
});

test('with only archived changes, the guidance points to history', async () => {
  renderHome(project([]));
  const guidance = await screen.findByRole('region', { name: 'Getting started' });
  expect(within(guidance).getByRole('heading', { name: 'No active changes' })).toBeTruthy();
  expect(within(guidance).getByRole('link', { name: 'History' })).toBeTruthy();
});

test('spec scenario: review badges show each state and link to the review view; never-reviewed changes have none', async () => {
  const states = ['pending', 'approved', 'stale', 'changes-requested', 'none'] as const;
  renderHome(project(states.map((review) => change(`c-${review}`, 'planning', 0, 0, { review }))));
  const badge = (id: string) =>
    document.querySelector(`[data-change="${id}"] [data-review]`) as HTMLAnchorElement | null;
  await waitFor(() => expect(badge('c-pending')).not.toBeNull());
  expect(states.map((review) => [review, badge(`c-${review}`)?.textContent ?? null])).toEqual([
    ['pending', 'Awaiting review'],
    ['approved', 'Approved'],
    ['stale', 'Changed since approval'],
    ['changes-requested', 'Changes requested'],
    ['none', null],
  ]);
  // The review view: the first finished single-file artifact, which has the review panel.
  expect(badge('c-pending')!.getAttribute('href')).toMatch(
    /\/changes\/c-pending\/docs\/proposal\.md$/,
  );
});

test('the review badge links to the change page when no single-file artifact is done yet', async () => {
  renderHome(
    project([
      change('add-x', 'planning', 0, 0, { review: 'pending', artifacts: artifacts('ready') }),
    ]),
  );
  await waitFor(() =>
    expect(document.querySelector('[data-review]')?.getAttribute('href')).toMatch(
      /\/changes\/add-x$/,
    ),
  );
});

/** The groups fixture as `/api/groups` resolves it: v1 (archived, in progress, planned) and accounts. */
const GROUPS: GroupsResponse = {
  exists: true,
  warnings: [],
  groups: [
    {
      id: 'v1',
      title: 'Stargaze v1',
      description: 'First public version',
      changes: ['add-signup', 'add-login', 'add-search'],
      members: [
        member('add-signup', 'archived', '2026-11-02-add-signup', 10, 10),
        { ...member('add-login', 'in-progress', 'add-login', 2, 8), current: true },
        member('add-search', 'planned', null),
      ],
      done: 1,
      tasks: { completed: 12, total: 18 },
      current: 'add-login',
    },
    {
      id: 'later',
      title: 'Later',
      description: null,
      changes: ['add-x'],
      members: [{ ...member('add-x', 'planned', null), current: true }],
      done: 0,
      tasks: { completed: 0, total: 0 },
      current: 'add-x',
    },
  ],
};

function member(
  name: string,
  state: GroupsResponse['groups'][number]['members'][number]['state'],
  changeId: string | null,
  completed?: number,
  total?: number,
) {
  return {
    name,
    state,
    changeId,
    progress: total === undefined ? null : { completed: completed ?? 0, total },
    currentSection: null,
    current: false,
  };
}

test('spec scenario: no groups file, no groups section', async () => {
  renderHome(populated);
  await screen.findByLabelText('Project summary');
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByRole('heading', { name: 'Groups' })).toBeNull();
  expect(document.querySelector('[data-group]')).toBeNull();
});

test('spec scenario: one group defined, listed with progress and its current change', async () => {
  renderHome(populated, GROUPS);
  const section = (await screen.findByRole('heading', { name: 'Groups' })).closest('section')!;
  // Above the active change list.
  const list = screen.getByRole('region', { name: 'Active changes' });
  expect(section.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  const v1 = section.querySelector<HTMLElement>('[data-group="v1"]')!;
  expect(within(v1).getByRole('link', { name: 'Stargaze v1' }).getAttribute('href')).toMatch(
    /\/groups\/v1$/,
  );
  expect(v1.textContent).toContain('1 of 3 changes done');
  expect(
    within(v1)
      .getByRole('progressbar', { name: 'Stargaze v1 tasks' })
      .getAttribute('aria-valuenow'),
  ).toBe('66');
  expect(v1.textContent).toContain('12/18');
  expect(v1.textContent).toContain('Current: add-login');
  expect(within(v1).getByRole('link', { name: 'add-login' }).getAttribute('href')).toMatch(
    /\/changes\/add-login$/,
  );

  // A planned current change has no link; a group without tasks says so.
  const later = section.querySelector<HTMLElement>('[data-group="later"]')!;
  expect(later.textContent).toContain('0 of 1 change done');
  expect(later.textContent).toContain('Current: add-x (planned)');
  expect(within(later).queryByRole('link', { name: /add-x/ })).toBeNull();
  expect(later.textContent).toContain('No tasks');
});

test('spec scenario: a broken groups file shows a warning and no groups; the rest still works', async () => {
  renderHome(populated, {
    exists: true,
    groups: [],
    warnings: [
      {
        path: 'openspec/.stargaze/groups.yaml',
        message: 'Invalid YAML (line 3), so no groups are shown: Unexpected flow-seq-end',
      },
    ],
  });
  const section = (await screen.findByRole('heading', { name: 'Groups' })).closest('section')!;
  expect(within(section).getByRole('list', { name: 'Warnings' }).textContent).toContain(
    'openspec/.stargaze/groups.yaml: Invalid YAML (line 3)',
  );
  expect(section.querySelector('[data-group]')).toBeNull();
  // Every other part of the page works.
  expect(rowNames()).toEqual(['add-login', 'add-export', 'add-search']);
  expect(screen.getByLabelText('Project summary')).toBeTruthy();
});
