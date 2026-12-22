// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EventSourceLike } from './api/live';
import type { ChangedEvent, ModelDefaultsResponse, ProjectResponse } from './api/types';
import { App } from './app';

class FakeEventSource implements EventSourceLike {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closed = false;
  close() {
    this.closed = true;
  }
  open() {
    act(() => this.onopen?.(new Event('open')));
  }
  fail() {
    act(() => this.onerror?.(new Event('error')));
  }
  send(event: ChangedEvent) {
    act(() => this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(event) })));
  }
}

function project(overrides: Partial<ProjectResponse> = {}): ProjectResponse {
  return {
    name: 'sample',
    store: null,
    steering: true,
    summary: {
      activeByState: { planning: 0, ready: 0, 'in-progress': 0, complete: 0 },
      tasks: { completed: 0, total: 0 },
      specs: 0,
      requirements: 0,
      archived: 0,
    },
    changes: [],
    warnings: [],
    ...overrides,
  };
}

let source: FakeEventSource;
let calls: string[];
let response: ProjectResponse;
let gates: { implement: boolean; archive: boolean; warning?: string };
let defaults: ModelDefaultsResponse;

/** Renders the app and waits until it has opened the event stream. */
async function renderApp() {
  const result = render(
    <App
      live={{
        connect: () => source,
        fetchJson: async (path) => {
          // The home page also asks for groups; this project has none.
          if (path === '/api/groups') return { exists: false, groups: [], warnings: [] };
          // The agent line and request lists; not counted here.
          if (path === '/api/agent') return { connected: true, connectedAt: null, waiting: false };
          if (path.startsWith('/api/requests')) return { requests: [] };
          if (path === '/api/lanes')
            return { defined: false, lanes: [{ id: 'lane-1', agent: null }] };
          if (path === '/api/session/lane-1') return { state: 'none', waiting: 0, entries: [] };
          if (path === '/api/priorities') return { changes: [], names: [], version: '' };
          if (path === '/api/setup') return { setup: false, folder: '/p', cli: true };
          if (path === '/api/project-health') return { problems: [] };
          if (path === '/api/cli') return { available: true };
          if (path === '/api/gates') return gates;
          if (path === '/api/models/defaults') return defaults;
          if (path === '/api/agents') {
            return {
              agents: [
                { id: 'claude', name: 'Claude Code', installed: true },
                { id: 'codex', name: 'Codex', installed: false },
              ],
            };
          }
          calls.push(path);
          return path === '/api/specs' ? { specs: [] } : response;
        },
      }}
    />,
  );
  await waitFor(() => expect(source.onmessage).not.toBeNull());
  return result;
}

beforeEach(() => {
  source = new FakeEventSource();
  calls = [];
  response = project();
  gates = { implement: true, archive: true };
  defaults = {};
  window.location.hash = '';
});
afterEach(cleanup);

test('the shell shows the project name and the navigation', async () => {
  await renderApp();
  expect(await screen.findByText('sample')).toBeTruthy();
  // The logo links home: its name comes from the wordmark's label.
  expect(screen.getByRole('link', { name: 'Stargaze' }).getAttribute('href')).toMatch(/\/$/);
  const nav = screen.getByRole('navigation', { name: 'Main' });
  expect([...nav.querySelectorAll('a')].map((a) => a.textContent)).toEqual([
    'Home',
    'Specs',
    'History',
    'Logs',
    'Project',
  ]);
  expect(screen.getByRole('heading', { name: 'Home' })).toBeTruthy();
});

test('spec scenario: the tab title names the project', async () => {
  await renderApp();
  await screen.findByText('sample');
  await waitFor(() => expect(document.title).toBe('sample · Stargaze'));
});

test('Tab goes through the top bar in reading order, with nothing taken out of turn', async () => {
  await renderApp();
  await screen.findByText('sample');
  const header = document.querySelector('header')!;
  const focusable = [
    ...header.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select'),
  ];
  // Without a positive tabindex, Tab follows this document order.
  expect(focusable.every((element) => element.tabIndex >= 0)).toBe(true);
  expect(
    [...document.querySelectorAll('[tabindex]')].filter(
      (element) => Number(element.getAttribute('tabindex')) > 0,
    ),
  ).toEqual([]);
  const names = focusable.map(
    (element) =>
      element.getAttribute('aria-label') ??
      (element.textContent?.trim() ||
        element.querySelector('[aria-label]')?.getAttribute('aria-label')),
  );
  expect(names).toEqual([
    'Stargaze',
    expect.stringMatching(/^No session/),
    'Guide',
    'Dark mode',
    'Menu',
  ]);
});

test.each([
  ['', 'Home'],
  ['#/changes/add-login', 'Home'],
  ['#/changes/add-login/docs/proposal.md', 'Home'],
  ['#/groups/v1', 'Home'],
  ['#/specs', 'Specs'],
  ['#/specs/auth', 'Specs'],
  ['#/history', 'History'],
  ['#/history/2026-01-01-add-x', 'History'],
  ['#/logs', 'Logs'],
  ['#/project', 'Project'],
])('the navigation marks the section of %s as %s', async (hash, section) => {
  window.location.hash = hash;
  await renderApp();
  const nav = screen.getByRole('navigation', { name: 'Main' });
  const current = [...nav.querySelectorAll('a[aria-current="page"]')].map((a) => a.textContent);
  expect(current).toEqual([section]);
});

test('the narrow-window menu holds the sections and closes on a page change', async () => {
  await renderApp();
  await screen.findByText('sample');
  const menu = screen.getByRole('button', { name: 'Menu' });
  fireEvent.click(menu);
  await waitFor(() => expect(menu.getAttribute('aria-expanded')).toBe('true'));
  expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(2);
  fireEvent.click(
    within(document.getElementById('narrow-menu')!).getByRole('link', { name: 'Specs' }),
  );
  await waitFor(() => expect(menu.getAttribute('aria-expanded')).toBe('false'));
});

test('spec scenario: the Project page lists both gates, and a switch writes the setting', async () => {
  window.location.hash = '#/project';
  const posted: unknown[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (input !== '/api/gates') return new Response('{}', { status: 200 });
    const body = JSON.parse(String(init?.body));
    posted.push(body);
    gates = { ...gates, ...body };
    return new Response(JSON.stringify(gates), { status: 200 });
  });
  await renderApp();
  const implement = await screen.findByRole('switch', {
    name: 'Implement waits for an approved plan',
  });
  expect(implement.getAttribute('aria-checked')).toBe('true');
  expect(
    screen
      .getByRole('switch', { name: 'Archive waits for all tasks done and an approved plan' })
      .getAttribute('aria-checked'),
  ).toBe('true');

  fireEvent.click(implement);
  await waitFor(() => expect(implement.getAttribute('aria-checked')).toBe('false'));
  expect(posted).toEqual([{ implement: false }]);
  vi.restoreAllMocks();
});

// add-request-models: the default models

const MODELS = {
  claude: [
    { id: 'opus', name: 'Opus 5.6' },
    { id: 'sonnet', name: 'Sonnet 5.6' },
  ],
};
/** The Project page with the models above; `save` answers a change of the defaults. */
async function renderModels(save: (body: object) => Response) {
  window.location.hash = '#/project';
  const posted: object[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (input === '/api/models') return new Response(JSON.stringify({ models: MODELS }));
    const body = JSON.parse(String(init?.body)) as object;
    posted.push(body);
    return save(body);
  });
  await renderApp();
  return posted;
}
const work = async (name: string) => within(await screen.findByRole('group', { name }));
const pick = async (name: string, from: string, to: string) => {
  fireEvent.click(await (await work(name)).findByRole('button', { name: `Model: ${from}` }));
  fireEvent.click(await screen.findByRole('option', { name: to }));
};

test('spec scenarios: each default model is set, and one is turned off without the other', async () => {
  const posted = await renderModels((body) => {
    defaults = JSON.parse(
      JSON.stringify({ ...defaults, ...body }, (_key, value) => value ?? undefined),
    );
    return new Response(JSON.stringify(defaults));
  });
  await pick('Writes the specs', 'Any free lane', 'Opus 5.6');
  await (await work('Writes the specs')).findByRole('button', { name: 'Model: Opus 5.6' });
  await pick('Writes the code', 'Any free lane', 'Sonnet 5.6');
  await pick('Writes the code', 'Sonnet 5.6', 'Any free lane');
  await (await work('Writes the code')).findByRole('button', { name: 'Model: Any free lane' });
  expect(posted).toEqual([
    { planning: { agent: 'claude', model: 'opus' } },
    { coding: { agent: 'claude', model: 'sonnet' } },
    { coding: null },
  ]);
  expect(
    (await work('Writes the specs')).getByRole('button', { name: 'Model: Opus 5.6' }),
  ).toBeTruthy();
  vi.restoreAllMocks();
});

test('spec scenario: an unusable models file is named, and a refused choice says why', async () => {
  defaults = { problem: 'openspec/.stargaze/models.yaml is not valid YAML' };
  await renderModels(
    () => new Response(JSON.stringify({ error: 'Fix the file first.' }), { status: 409 }),
  );
  expect((await screen.findByRole('status')).textContent).toContain(
    'models.yaml is not valid YAML',
  );
  await pick('Writes the code', 'Any free lane', 'Opus 5.6');
  expect((await screen.findByRole('alert')).textContent).toBe('Fix the file first.');
  vi.restoreAllMocks();
});

test('a default stays visible when its model is no longer offered, or its agent not installed', async () => {
  defaults = {
    planning: { agent: 'claude', model: 'opus-3' },
    coding: { agent: 'codex', model: 'gpt' },
  };
  await renderModels(() => new Response('{}'));
  await (await work('Writes the specs')).findByRole('button', { name: 'Model: opus-3' });
  expect((await work('Writes the code')).getByRole('button', { name: 'Model: gpt' })).toBeTruthy();
  vi.restoreAllMocks();
});

test('an unreadable gates file shows its warning, with both gates on', async () => {
  window.location.hash = '#/project';
  gates = { implement: true, archive: true, warning: 'openspec/.stargaze/gates.yaml is not valid' };
  await renderApp();
  expect((await screen.findByRole('status')).textContent).toContain('gates.yaml');
});

test('routes use the hash: #/specs shows the specs page', async () => {
  window.location.hash = '#/specs';
  await renderApp();
  expect(await screen.findByRole('heading', { name: 'Specs' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Specs' }).getAttribute('aria-current')).toBe('page');
});

test('spec scenario: a simulated change event triggers a re-fetch', async () => {
  await renderApp();
  source.open();
  await screen.findByText('sample');
  expect(calls).toEqual(['/api/project']);

  response = project({ name: 'renamed' });
  source.send({ type: 'changed', scopes: ['change:add-login'] });

  expect(await screen.findByText('renamed')).toBeTruthy();
  expect(calls).toEqual(['/api/project', '/api/project']);
});

test('spec scenario: after a reconnect, everything is fetched again', async () => {
  await renderApp();
  source.open();
  await screen.findByText('sample');

  source.fail();
  expect(screen.getByRole('status').textContent).toContain('Reconnecting');

  response = project({ name: 'after reconnect' });
  source.open();
  expect(await screen.findByText('after reconnect')).toBeTruthy();
  expect(screen.queryByText(/Reconnecting/)).toBeNull();
  expect(calls).toHaveLength(2);
});

test('the first connection does not re-fetch', async () => {
  await renderApp();
  await screen.findByText('sample');
  source.open();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(calls).toHaveLength(1);
});

test('a store-backed project shows the notice', async () => {
  response = project({ store: 'team-plans' });
  await renderApp();
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('"team-plans"'));
});

test('the event stream closes when the app unmounts', async () => {
  const { unmount } = await renderApp();
  await screen.findByText('sample');
  unmount();
  // Preact runs effect cleanups right after unmounting, not during it.
  await waitFor(() => expect(source.closed).toBe(true));
});

// add-guided-setup 2.3: offered from the guide only in an empty project

test('spec scenario: empty project: the guide offers the guided setup, which replaces it', async () => {
  localStorage.clear();
  response = project({ steering: false });
  await renderApp();
  source.open();
  const guide = await screen.findByRole('dialog', { name: 'Guide' });
  fireEvent.click(await within(guide).findByRole('button', { name: 'Set up step by step' }));
  expect(screen.queryByRole('dialog', { name: 'Guide' })).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Set up step by step' })).toBeTruthy();
});

test('with steering, the guide does not offer the guided setup', async () => {
  localStorage.clear();
  await renderApp();
  source.open();
  const guide = await screen.findByRole('dialog', { name: 'Guide' });
  await screen.findByText('sample');
  expect(within(guide).queryByRole('button', { name: 'Set up step by step' })).toBeNull();
});

test('spec scenario: project with specs: no steering, but specs or archived changes, so no guided setup', async () => {
  localStorage.clear();
  const base = project({ steering: false });
  response = { ...base, summary: { ...base.summary, specs: 3, archived: 1 } };
  await renderApp();
  source.open();
  const guide = await screen.findByRole('dialog', { name: 'Guide' });
  await screen.findByText('sample');
  expect(within(guide).queryByRole('button', { name: 'Set up step by step' })).toBeNull();
});
