import { expect, test } from 'vitest';
import { healthProblems, LONG_CONTEXT_CHARS } from '../../src/core/health.js';
import type { ChangeModel, ProjectModel, SpecModel } from '../../src/core/project.js';
import type { DeltaSpec } from '../../src/core/specs.js';

const NOW = new Date('2026-12-18T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

function change(id: string, fields: Partial<ChangeModel> = {}): ChangeModel {
  return {
    id,
    name: id,
    archived: false,
    archivedOn: null,
    path: `openspec/changes/${id}`,
    lastModified: daysAgo(1),
    schema: { name: 'spec-driven', from: 'default', source: 'builtin' },
    artifacts: [],
    state: 'in-progress',
    progress: { completed: 1, total: 3, inProgress: 0 },
    tasks: [],
    sections: [],
    currentTask: null,
    deltas: [],
    files: [],
    warnings: [],
    ...fields,
  } as ChangeModel;
}

function spec(id: string, purpose: string): SpecModel {
  return {
    id,
    path: `openspec/specs/${id}/spec.md`,
    purpose,
    requirementCount: 1,
    requirements: [],
    warnings: [],
    changes: [],
  };
}

function project(fields: Partial<ProjectModel> = {}): ProjectModel {
  return {
    name: 'shop',
    root: '/shop',
    store: null,
    context: 'Node 22.',
    summary: {
      activeByState: { planning: 0, ready: 0, 'in-progress': 0, complete: 0 },
      tasks: { completed: 0, total: 0 },
      specs: 0,
      requirements: 0,
      archived: 0,
    },
    changes: [],
    archived: [],
    specs: [],
    warnings: [],
    ...fields,
  };
}

const delta = (id: string, fields: Partial<DeltaSpec>): DeltaSpec => ({
  id,
  path: `x/${id}/spec.md`,
  added: [],
  modified: [],
  removed: [],
  renamed: [],
  ...fields,
});
const req = (name: string) => ({ name, line: 1, scenarios: [] });
const checks = (model: ProjectModel) => healthProblems(model, NOW).map((problem) => problem.id);

test('a healthy project has no problems', () => {
  expect(
    healthProblems(
      project({ changes: [change('add-login')], specs: [spec('auth', 'Login.')] }),
      NOW,
    ),
  ).toEqual([]);
});

test('missing steering links to the questionnaire', () => {
  expect(healthProblems(project({ context: '' }), NOW)).toEqual([
    expect.objectContaining({
      check: 'steering',
      fix: { type: 'link', label: 'Set up the steering', href: '/onboarding' },
    }),
  ]);
});

test('a context is long from 2,001 characters, and the fix asks to shorten it', () => {
  expect(checks(project({ context: 'x'.repeat(LONG_CONTEXT_CHARS) }))).toEqual([]);
  const [problem] = healthProblems(project({ context: 'x'.repeat(LONG_CONTEXT_CHARS + 1) }), NOW);
  expect(problem).toMatchObject({
    check: 'long-context',
    message: 'The project context is 2,001 characters long.',
    fix: { type: 'request', request: { kind: 'other', change: null } },
  });
});

test('spec scenario: a spec whose purpose is TBD gets a fix that writes it', () => {
  const problems = healthProblems(
    project({
      specs: [
        spec('agent-session', 'TBD - created by archiving change add-dashboard-session.'),
        spec('auth', 'Lets users log in.'),
      ],
    }),
    NOW,
  );
  expect(problems).toEqual([
    {
      id: 'spec-purpose:agent-session',
      check: 'spec-purpose',
      message: 'The spec agent-session has no purpose.',
      why: 'The purpose tells readers and agents what the capability is for.',
      fix: {
        type: 'request',
        label: 'Ask the agent to write it',
        request: {
          kind: 'other',
          change: null,
          text: 'Write the Purpose of openspec/specs/agent-session/spec.md: one or two sentences on what the capability is for, from its requirements. Change nothing else.',
        },
      },
    },
  ]);
});

test('a written task list without checkboxes is a problem; a change still planning is not', () => {
  const tasks = (status: 'done' | 'ready') => [
    { id: 'tasks', generates: 'tasks.md', status, requires: [], missing: [] },
  ];
  const empty = { completed: 0, total: 0, inProgress: 0 };
  expect(
    checks(
      project({
        changes: [
          change('add-a', { artifacts: tasks('done'), progress: empty }),
          change('add-b', { artifacts: tasks('ready'), progress: empty, state: 'planning' }),
        ],
      }),
    ),
  ).toEqual(['no-tasks:add-a']);
});

test('a change is stale from 14 days without a file change', () => {
  const problems = healthProblems(
    project({
      changes: [
        change('add-a', { lastModified: daysAgo(13.9) }),
        change('add-b', { lastModified: daysAgo(14) }),
      ],
    }),
    NOW,
  );
  expect(problems).toEqual([
    expect.objectContaining({
      id: 'stale:add-b',
      message: 'The change add-b has been unchanged for 14 days.',
      fix: expect.objectContaining({
        request: expect.objectContaining({ kind: 'explore', change: 'add-b' }),
      }),
    }),
  ]);
});

test('spec scenario: two changes modifying one requirement conflict; adding alone does not', () => {
  const problems = healthProblems(
    project({
      changes: [
        change('add-sso', { deltas: [delta('user-auth', { modified: [req('Session expiry')] })] }),
        change('add-login', {
          deltas: [
            delta('user-auth', { modified: [req('Session expiry')], added: [req('Lockout')] }),
          ],
        }),
        change('add-lockout', { deltas: [delta('user-auth', { added: [req('Lockout')] })] }),
        change('drop-remember', { deltas: [delta('user-auth', { removed: ['Lockout'] })] }),
      ],
    }),
    NOW,
  );
  expect(problems.map((problem) => problem.message)).toEqual([
    'add-login and add-sso both change the requirement "Session expiry" of user-auth.',
  ]);
});

test('removing and renaming count as changing a requirement', () => {
  expect(
    checks(
      project({
        changes: [
          change('add-a', { deltas: [delta('auth', { removed: ['Login'] })] }),
          change('add-b', {
            deltas: [delta('auth', { renamed: [{ from: 'Login', to: 'Sign in' }] })],
          }),
        ],
      }),
    ),
  ).toEqual(['overlap:add-a:add-b:auth:Login']);
});
