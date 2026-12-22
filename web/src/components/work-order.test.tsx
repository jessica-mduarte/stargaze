// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { Router } from 'wouter-preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type { WorkOrderResponse } from '../api/types';
import { WorkOrderSection } from './work-order';

const LOGIN = { name: 'add-login', dependsOn: [] };
const SEARCH = {
  name: 'add-search',
  dependsOn: [
    { name: 'add-login', state: 'active' as const },
    { name: 'add-db', state: 'archived' as const },
    { name: 'typo', state: 'unknown' as const },
  ],
};

let order: WorkOrderResponse;
let posts: unknown[];
let answer: { status: number; body: unknown };

beforeEach(() => {
  order = {
    changes: [LOGIN, SEARCH],
    names: ['add-db', 'add-login', 'add-search', 'add-ui'],
    version: 'v1',
  };
  posts = [];
  answer = { status: 200, body: { ...order, changes: [SEARCH, LOGIN], version: 'v2' } };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    posts.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function renderSection() {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async () => order,
  });
  render(
    <LiveContext.Provider value={live}>
      <Router>
        <WorkOrderSection />
      </Router>
    </LiveContext.Provider>,
  );
  await screen.findByRole('list', { name: 'Work order' });
  return live;
}
const rows = () =>
  [...document.querySelectorAll('[data-change]')].map((row) => row.getAttribute('data-change'));
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

test('spec scenario: move a change up; the next save uses the new version', async () => {
  const live = await renderSection();
  expect(rows()).toEqual(['add-login', 'add-search']);
  expect(button('Move add-login up').disabled).toBe(true);
  expect(button('Move add-search down').disabled).toBe(true);
  fireEvent.click(button('Move add-search up'));
  await waitFor(() => expect(rows()).toEqual(['add-search', 'add-login']));
  fireEvent.click(button('Move add-login up'));
  await waitFor(() =>
    expect(posts).toEqual([
      { change: 'add-search', move: 'up', version: 'v1' },
      { change: 'add-login', move: 'up', version: 'v2' },
    ]),
  );
  // A later change of the file replaces the answer of the save.
  order = { ...order, changes: [LOGIN], version: 'v3' };
  live.refetch(() => true);
  await waitFor(() => expect(rows()).toEqual(['add-login']));
});

test('spec scenarios: each dependency shows its state and can be removed', async () => {
  await renderSection();
  const states = [...document.querySelectorAll('[data-state]')].map((tag) => tag.textContent);
  expect(states).toEqual(['add-loginnot archived', 'add-dbarchived', 'typounknown']);
  expect(screen.getByText('Depends on nothing')).toBeTruthy();
  fireEvent.click(button('Remove typo from what add-search depends on'));
  await waitFor(() =>
    expect(posts).toEqual([
      { change: 'add-search', dependsOn: ['add-login', 'add-db'], version: 'v1' },
    ]),
  );
});

test('spec scenario: a dependency is chosen from the other active and archived changes', async () => {
  await renderSection();
  await openPicker();
  // Active changes first, then the archived ones.
  expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual([
    'Active',
    'Archived',
  ]);
  expect(options()).toEqual(['add-search', 'add-db', 'add-ui']);
  fireEvent.click(screen.getByRole('option', { name: 'add-search' }));
  await waitFor(() =>
    expect(posts).toEqual([{ change: 'add-login', dependsOn: ['add-search'], version: 'v1' }]),
  );
  expect(screen.queryByRole('combobox')).toBeNull();
});

const options = () => screen.queryAllByRole('option').map((option) => option.textContent);
async function openPicker() {
  fireEvent.click(button('Add a dependency to add-login'));
  const input = await screen.findByRole<HTMLInputElement>('combobox', { name: 'Search changes' });
  await waitFor(() => expect(document.activeElement).toBe(input));
  return input;
}

test('spec scenario: the choices are searched, and chosen with the keyboard', async () => {
  await renderSection();
  const input = await openPicker();
  const highlighted = () => screen.getByRole('option', { selected: true });
  expect(highlighted().textContent).toBe('add-search');
  fireEvent.input(input, { target: { value: ' ADD-U ' } });
  await waitFor(() => expect(options()).toEqual(['add-ui']));
  fireEvent.input(input, { target: { value: 'nothing' } });
  await screen.findByText('No changes match this search.');
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(posts).toEqual([]);
  fireEvent.input(input, { target: { value: '' } });
  await waitFor(() => expect(options()).toHaveLength(3));
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  await waitFor(() => expect(highlighted().textContent).toBe('add-db'));
  expect(input.getAttribute('aria-activedescendant')).toBe(highlighted().id);
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() =>
    expect(posts).toEqual([{ change: 'add-login', dependsOn: ['add-db'], version: 'v1' }]),
  );
});

test('the picker closes on Escape and when the focus leaves it, saving nothing', async () => {
  await renderSection();
  fireEvent.keyDown(await openPicker(), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  expect(document.activeElement).toBe(button('Add a dependency to add-login'));
  await openPicker();
  button('Move add-search up').focus();
  await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  expect(posts).toEqual([]);
});

test('a refused save says why and keeps the list', async () => {
  answer = { status: 409, body: { error: 'The work order changed. Reload and try again.' } };
  await renderSection();
  fireEvent.click(button('Move add-search up'));
  expect((await screen.findByRole('alert')).textContent).toContain('Reload');
  expect(rows()).toEqual(['add-login', 'add-search']);
});

test('a file that cannot be read is named, and nothing can be saved over it', async () => {
  order = { ...order, problem: 'openspec/.stargaze/priorities.yaml is not valid YAML' };
  await renderSection();
  expect(screen.getByRole('status').textContent).toContain('priorities.yaml is not valid YAML');
  expect(button('Move add-search up').disabled).toBe(true);
  expect(screen.queryByRole('button', { name: /^Add a dependency/ })).toBeNull();
});
