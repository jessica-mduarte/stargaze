// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, expect, test } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type {
  ActiveChangeListItem,
  ArtifactStatus,
  ChangeState,
  Phase,
  GroupsResponse,
  ProjectResponse,
} from '../api/types';
import { HomePage } from './home';

function artifacts(status: ArtifactStatus['status'] = 'done'): ArtifactStatus[] {
  return ['proposal', 'specs', 'design', 'tasks'].map((id) => ({
    id,
    generates: `${id}.md`,
    status,
    requires: [],
    missing: [],
  }));
}

const STATE_OF: Record<Phase, ChangeState> = {
  planning: 'planning',
  'in-review': 'ready',
  approved: 'ready',
  applying: 'in-progress',
  'ready-to-archive': 'complete',
};

function change(
  id: string,
  phase: Phase,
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
    state: STATE_OF[phase],
    phase,
    gates: {
      implement: { open: phase !== 'planning' && phase !== 'in-review', missing: [] },
      archive: { open: phase === 'ready-to-archive', missing: [] },
    },
    gateSkipped: false,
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
    change('add-login', 'applying', 4, 10, {
      currentSection: '2. Server',
      warnings: [{ path: 'openspec/changes/add-login/tasks.md', message: 'Odd checkbox' }],
    }),
    change('add-export', 'applying', 1, 6),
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
      path === '/api/groups'
        ? groups
        : path === '/api/requests'
          ? { requests: [] }
          : path === '/api/priorities'
            ? { changes: [], names: [], version: '' }
            : response,
  });
  return render(
    <LiveContext.Provider value={live}>
      <HomePage />
    </LiveContext.Provider>,
  );
}

/** The rows of the Changes window: one link per change. */
const rows = () =>
  within(screen.getByRole('region', { name: 'Changes' })).queryAllByRole('link') as HTMLElement[];
const rowNames = () => rows().map((row) => row.getAttribute('href')!.split('/').at(-1));

afterEach(cleanup);

test('spec scenario: the summary line shows counts and combined task completion', async () => {
  renderHome(populated);
  const summary = await screen.findByLabelText('Project summary');
  // 5 of 16 tasks across the active changes.
  expect(summary.textContent).toBe(
    '3 active changes · 5 of 16 tasks done (31%) · 2 specs with 7 requirements · 5 archived',
  );
  expect(
    within(screen.getByRole('region', { name: 'Changes' })).getByText('3 active'),
  ).toBeTruthy();
});

test('the Changes window lists changes in workflow order, each with its phase', async () => {
  renderHome(
    project([
      change('add-done', 'ready-to-archive', 3, 3),
      change('add-plan', 'planning', 0, 0),
      change('add-run', 'applying', 1, 2),
      change('add-ok', 'approved', 0, 5),
      change('add-rev', 'in-review', 0, 5),
    ]),
  );
  await screen.findByRole('region', { name: 'Changes' });
  expect(rowNames()).toEqual(['add-plan', 'add-rev', 'add-ok', 'add-run', 'add-done']);
  const phases = ['Planning', 'In review', 'Approved', 'Applying', 'Ready to archive'];
  rows().forEach((row, index) => expect(within(row).getByText(phases[index]!)).toBeTruthy());
});

test('a row links to its change and shows its phase and task count', async () => {
  renderHome(populated);
  await screen.findByRole('region', { name: 'Changes' });
  expect(rowNames()).toEqual(['add-search', 'add-login', 'add-export']);
  const login = rows()[1]!;
  expect(login.getAttribute('href')).toMatch(/\/changes\/add-login$/);
  expect(within(login).getByText('add-login')).toBeTruthy();
  expect(within(login).getByText('Applying')).toBeTruthy();
  expect(login.textContent).toContain('4 of 10 tasks done');
});

test('spec scenario: a row shows the impact on the specs with marks, a size and a detail line', async () => {
  renderHome(
    project([
      change('add-login', 'applying', 0, 1, {
        impact: { specs: 1, added: 3, modified: 2, removed: 0, renamed: 0 },
      }),
      change('add-docs', 'applying', 0, 1),
    ]),
  );
  await screen.findByRole('region', { name: 'Changes' });
  const [login, docs] = rows();
  expect(login!.textContent).toContain('▮▮▯medium impact');
  expect(within(login!).getByText('3 added, 2 changed in 1 spec')).toBeTruthy();
  expect(docs!.textContent).toContain('▯▯▯No spec changes');
  expect(docs!.textContent).not.toContain('impact');
});

test('the name filter narrows the Changes window', async () => {
  renderHome(populated);
  await screen.findByRole('region', { name: 'Changes' });
  const input = screen.getByRole('searchbox', { name: 'Filter by name' });

  fireEvent.input(input, { target: { value: 'EXP' } });
  expect(rowNames()).toEqual(['add-export']);

  fireEvent.input(input, { target: { value: 'nothing' } });
  expect(rowNames()).toEqual([]);
  expect(screen.getByText('No changes match this filter.')).toBeTruthy();
});

test('a change with problems shows how many; the others show no badge', async () => {
  const warning = { path: 'openspec/changes/add-two/tasks.md', message: 'Odd checkbox' };
  renderHome(
    project([
      change('add-one', 'applying', 0, 1, { warnings: [warning] }),
      change('add-two', 'applying', 0, 1, { warnings: [warning, warning] }),
      change('add-none', 'applying', 0, 1),
    ]),
  );
  await screen.findByRole('region', { name: 'Changes' });
  const [one, two, none] = rows();
  expect(within(one!).getByText('1 problem')).toBeTruthy();
  expect(within(two!).getByText('2 problems')).toBeTruthy();
  expect(within(none!).queryByText(/problem/)).toBeNull();
});

test('project warnings are listed on the page', async () => {
  renderHome(populated);
  const list = await screen.findByRole('list', { name: 'Warnings' });
  expect(list.textContent).toContain('Unknown key "foo"');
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
  expect(rowNames()).toEqual([]);
  expect(screen.getByText('No active changes.')).toBeTruthy();
  expect(screen.getByLabelText('Project summary').textContent).toContain('no tasks yet');
});

test('with only archived changes, the guidance points to history', async () => {
  renderHome(project([]));
  const guidance = await screen.findByRole('region', { name: 'Getting started' });
  expect(within(guidance).getByRole('heading', { name: 'No active changes' })).toBeTruthy();
  expect(within(guidance).getByRole('link', { name: 'History' })).toBeTruthy();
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
        { ...member('add-login', 'applying', 'add-login', 2, 8), current: true },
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
  // Above the Changes window.
  const list = screen.getByRole('region', { name: 'Changes' });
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
  expect(rowNames()).toEqual(['add-search', 'add-login', 'add-export']);
  expect(screen.getByLabelText('Project summary')).toBeTruthy();
});
