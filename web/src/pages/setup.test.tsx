// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { EventSourceLike } from '../api/live';
import type { InitResult, SetupResponse } from '../api/types';
import { App } from '../app';
import { INSTALL_LINE } from './setup';

let setup: SetupResponse;
let initAnswer: () => Promise<Response>;
let posts: string[];

function renderApp() {
  render(
    <App
      live={{
        connect: () =>
          ({ onopen: null, onmessage: null, onerror: null, close() {} }) as EventSourceLike,
        fetchJson: async (path) => {
          if (path === '/api/setup') return setup;
          // The dashboard after setup; not under test here.
          return new Promise(() => {});
        },
      }}
    />,
  );
}

const json = (body: InitResult) => new Response(JSON.stringify(body), { status: 200 });

beforeEach(() => {
  window.location.hash = '';
  setup = { setup: true, folder: 'C:\\work\\shop', cli: true };
  posts = [];
  initAnswer = async () => json({ ok: true, output: 'OpenSpec Setup Complete' });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    posts.push(String(input));
    return initAnswer();
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('setup mode shows the folder and posts nothing until the user confirms', async () => {
  renderApp();
  expect((await screen.findByLabelText('Folder')).textContent).toBe('C:\\work\\shop');
  expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  expect(posts).toEqual([]);
});

test('spec scenario: confirming runs the setup, then opens the questionnaire', async () => {
  let finish!: (response: Response) => void;
  initAnswer = () => new Promise((resolve) => (finish = resolve));
  renderApp();
  fireEvent.click(await screen.findByRole('button', { name: 'Set up OpenSpec here' }));
  expect(await screen.findByText('Running openspec init…')).toBeTruthy();
  expect(posts).toEqual(['/api/setup/init']);
  setup = { ...setup, setup: false };
  finish(json({ ok: true, output: '' }));
  await waitFor(() => expect(window.location.hash).toBe('#/onboarding'));
});

test('spec scenario: a failed setup shows the CLI output and stays on the page', async () => {
  initAnswer = async () =>
    json({ ok: false, error: 'openspec init exited with code 2', output: 'Permission denied' });
  renderApp();
  fireEvent.click(await screen.findByRole('button', { name: 'Set up OpenSpec here' }));
  expect(await screen.findByText('Setup failed: openspec init exited with code 2')).toBeTruthy();
  expect(screen.getByText('Permission denied')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Set up OpenSpec here' })).toBeTruthy();
  expect(window.location.hash).toBe('');
});

test('spec scenario: without the OpenSpec CLI, install guidance replaces the button', async () => {
  setup = { ...setup, cli: false };
  renderApp();
  expect(await screen.findByText(INSTALL_LINE)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Set up OpenSpec here' })).toBeNull();
});
