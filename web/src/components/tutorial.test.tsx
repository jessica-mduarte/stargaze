// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EventSourceLike } from '../api/live';
import { App } from '../app';
import { TUTORIAL_KEY, TUTORIAL_STEPS } from './tutorial';

let posts: string[];

function renderApp() {
  return render(
    <App
      live={{
        connect: () =>
          ({ onopen: null, onmessage: null, onerror: null, close() {} }) as EventSourceLike,
        fetchJson: async (path) => {
          if (path === '/api/setup') return { setup: false, folder: '/p', cli: true };
          return new Promise(() => {});
        },
      }}
    />,
  );
}

beforeEach(() => {
  window.location.hash = '';
  localStorage.clear();
  posts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    posts.push(String(input));
    return new Response('{}');
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const dialog = () => screen.findByRole('dialog', { name: 'Guide' });

test('spec scenario: the first visit shows step 1, and Next and Back walk the five steps', async () => {
  renderApp();
  const guide = within(await dialog());
  expect(guide.getByText('Step 1 of 5')).toBeTruthy();
  expect(guide.getByRole('heading').textContent).toBe('Steering');
  expect(guide.queryByRole('button', { name: 'Back' })).toBeNull();
  for (const step of TUTORIAL_STEPS.slice(1)) {
    fireEvent.click(guide.getByRole('button', { name: 'Next' }));
    expect(guide.getByRole('heading').textContent).toBe(step.title);
  }
  expect(guide.queryByRole('button', { name: 'Next' })).toBeNull();
  fireEvent.click(guide.getByRole('button', { name: 'Back' }));
  expect(guide.getByRole('heading').textContent).toBe('Apply');
  expect(TUTORIAL_STEPS.map((step) => step.title)).toEqual([
    'Steering',
    'Propose',
    'Review',
    'Apply',
    'Archive',
  ]);
});

test('spec scenario: dismissed for good, it stays closed after a reload and Guide reopens it', async () => {
  const first = renderApp();
  fireEvent.click(within(await dialog()).getByRole('button', { name: "Don't show again" }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(localStorage.getItem(TUTORIAL_KEY)).toBe('dismissed');
  first.unmount();

  renderApp();
  await screen.findByRole('button', { name: 'Guide' });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Guide' }));
  expect(within(await dialog()).getByText('Step 1 of 5')).toBeTruthy();
});

test('Close hides it for this page load only', async () => {
  const first = renderApp();
  fireEvent.click(within(await dialog()).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  first.unmount();
  renderApp();
  expect(await dialog()).toBeTruthy();
});

test('it opens by itself on the home page only', async () => {
  window.location.hash = '#/specs';
  renderApp();
  await screen.findByRole('button', { name: 'Guide' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('spec scenario: going through the tutorial sends nothing to the server', async () => {
  renderApp();
  const guide = within(await dialog());
  for (let step = 1; step < TUTORIAL_STEPS.length; step++) {
    fireEvent.click(guide.getByRole('button', { name: 'Next' }));
  }
  fireEvent.click(guide.getByRole('button', { name: "Don't show again" }));
  expect(posts).toEqual([]);
});
