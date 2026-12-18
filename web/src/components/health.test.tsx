// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type { HealthProblem } from '../api/types';
import { HEALTH_VISIBLE, HealthList } from './health';

let posts: { url: string; body: unknown }[];

function renderList(problems: HealthProblem[]) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async () => ({ problems }),
  });
  return render(
    <LiveContext.Provider value={live}>
      <HealthList />
    </LiveContext.Provider>,
  );
}

const purpose = (id: string): HealthProblem => ({
  id: `spec-purpose:${id}`,
  check: 'spec-purpose',
  message: `The spec ${id} has no purpose.`,
  why: 'The purpose tells readers and agents what the capability is for.',
  fix: {
    type: 'request',
    label: 'Ask the agent to write it',
    request: { kind: 'other', change: null, text: `Write the Purpose of ${id}.` },
  },
});

const steering: HealthProblem = {
  id: 'steering',
  check: 'steering',
  message: 'The project has no steering.',
  why: 'Every change is planned against the context.',
  fix: { type: 'link', label: 'Set up the steering', href: '/onboarding' },
};

beforeEach(() => {
  posts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    posts.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ id: 9, state: 'sent' }), { status: 201 });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('spec scenario: a healthy project shows no health list', async () => {
  const { container } = renderList([]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(container.textContent).toBe('');
});

test('spec scenario: a spec without a purpose, with why and a fix that sends the request', async () => {
  renderList([purpose('agent-session')]);
  const list = await screen.findByRole('region', { name: 'Project health' });
  expect(within(list).getByText('The spec agent-session has no purpose.')).toBeTruthy();
  expect(within(list).getByText(/what the capability is for/)).toBeTruthy();
  fireEvent.click(within(list).getByRole('button', { name: 'Ask the agent to write it' }));
  await waitFor(() =>
    expect(posts).toEqual([
      {
        url: '/api/requests',
        body: { kind: 'other', change: null, text: 'Write the Purpose of agent-session.' },
      },
    ]),
  );
  expect((await within(list).findByRole('status')).textContent).toBe(
    'Sent to the agent as request #9.',
  );
});

test('missing steering links to the questionnaire', async () => {
  renderList([steering]);
  const link = await screen.findByRole('link', { name: 'Set up the steering' });
  expect(link.getAttribute('href')).toBe('/onboarding');
});

test('problems are grouped by check and collapsed beyond five', async () => {
  const many = ['a', 'b', 'c', 'd', 'e', 'f'].map(purpose);
  renderList([many[0]!, steering, ...many.slice(1)]);
  const list = await screen.findByRole('region', { name: 'Project health' });
  expect(within(list).getByRole('heading').textContent).toBe('Project health: 7 things to look at');
  const items = () =>
    within(list)
      .getAllByRole('listitem')
      .map((item) => item.firstChild!.textContent);
  expect(items()).toHaveLength(HEALTH_VISIBLE);
  expect(items().slice(0, 2)).toEqual(['The spec a has no purpose.', 'The spec b has no purpose.']);
  fireEvent.click(within(list).getByRole('button', { name: 'Show all 7' }));
  expect(items()).toHaveLength(7);
  expect(items().at(-1)).toBe('The project has no steering.');
});
