// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, expect, test } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type {
  ActiveChangeListItem,
  ArtifactStatus,
  ChangeState,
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
    ...overrides,
  };
}

function project(changes: ActiveChangeListItem[], overrides: Partial<ProjectResponse> = {}) {
  const activeByState = { planning: 0, ready: 0, 'in-progress': 0, complete: 0 };
  for (const item of changes) activeByState[item.state] += 1;
  return {
    name: 'sample',
    store: null,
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

function renderHome(response: ProjectResponse) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async () => response,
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

test('spec scenario: the summary shows counts and combined task completion', async () => {
  renderHome(populated);
  const summary = await screen.findByLabelText('Project summary');
  const text = summary.textContent ?? '';
  expect(text).toContain('Active changes3');
  expect(text).toContain('1 planning, 2 in progress');
  // 5 of 16 tasks across the active changes.
  expect(text).toContain('Tasks done31%5 of 16');
  expect(text).toContain('Specs27 requirements');
  expect(text).toContain('Archived5');
});

test('spec scenario: an in-progress row shows 4/10, a 40% bar, four done chips and its section', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  expect(rowNames()).toEqual(['add-login', 'add-export', 'add-search']);

  const row = within(document.querySelector('[data-change="add-login"]') as HTMLElement);
  expect(row.getByRole('link', { name: 'add-login' }).getAttribute('href')).toContain(
    '/changes/add-login',
  );
  expect(row.getByText('In progress')).toBeTruthy();
  expect(row.getByText('4/10')).toBeTruthy();
  expect(row.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
  const chips = row.getByRole('list', { name: 'Artifacts' }).querySelectorAll('li');
  expect([...chips].map((chip) => chip.textContent)).toEqual([
    'proposal: done',
    'specs: done',
    'design: done',
    'tasks: done',
  ]);
  expect(row.getByText('2. Server')).toBeTruthy();
});

test('warnings show next to the affected change and for the project', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  const row = within(document.querySelector('[data-change="add-login"]') as HTMLElement);
  expect(row.getByRole('list', { name: 'Warnings' }).textContent).toContain('Odd checkbox');
  const other = document.querySelector('[data-change="add-export"]') as HTMLElement;
  expect(within(other).queryByRole('list', { name: 'Warnings' })).toBeNull();
  expect(screen.getAllByRole('list', { name: 'Warnings' })[0]!.textContent).toContain(
    'Unknown key "foo"',
  );
});

test('a change without tasks and with a blocked artifact', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  const row = within(document.querySelector('[data-change="add-search"]') as HTMLElement);
  expect(row.getByText('No tasks')).toBeTruthy();
  expect(row.getByTitle('tasks: blocked')).toBeTruthy();
});

test('spec scenario: the "in progress" filter lists only in-progress changes', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  const filters = within(screen.getByRole('group', { name: 'Filter by state' }));

  fireEvent.click(filters.getByRole('button', { name: 'In progress (2)' }));
  expect(rowNames()).toEqual(['add-login', 'add-export']);
  expect(
    filters.getByRole('button', { name: 'In progress (2)' }).getAttribute('aria-pressed'),
  ).toBe('true');

  fireEvent.click(filters.getByRole('button', { name: 'Planning (1)' }));
  expect(rowNames()).toEqual(['add-search']);

  fireEvent.click(filters.getByRole('button', { name: 'All (3)' }));
  expect(rowNames()).toHaveLength(3);
});

test('the name filter combines with the state filter', async () => {
  renderHome(populated);
  await screen.findByLabelText('Active changes');
  const input = screen.getByRole('searchbox', { name: 'Filter by name' });

  fireEvent.input(input, { target: { value: 'EXP' } });
  expect(rowNames()).toEqual(['add-export']);

  fireEvent.click(screen.getByRole('button', { name: 'Planning (1)' }));
  expect(rowNames()).toEqual([]);
  expect(screen.getByText('No changes match these filters.')).toBeTruthy();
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
  expect(screen.getByLabelText('Project summary').textContent).toContain('No tasks yet');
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
