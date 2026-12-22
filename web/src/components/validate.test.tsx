// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type { ValidateResult } from '../api/types';
import { INSTALL_LINE } from '../pages/setup';
import { useValidation } from './validate';

/** The button with its result, which the home page places apart. */
function ValidateProject() {
  const { button, result } = useValidation();
  return (
    <>
      {button}
      {result}
    </>
  );
}

let posts: { url: string; body: unknown }[];
let validation: () => Promise<Response>;

function renderPanel(available = true) {
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async () => ({ available }),
  });
  render(
    <LiveContext.Provider value={live}>
      <ValidateProject />
    </LiveContext.Provider>,
  );
}

const answer = (body: ValidateResult) => new Response(JSON.stringify(body), { status: 200 });

beforeEach(() => {
  posts = [];
  validation = async () => answer({ ok: true, checked: 4, failed: [] });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    posts.push({ url, body: JSON.parse(String(init?.body)) });
    if (url === '/api/validate') return validation();
    return new Response(JSON.stringify({ id: 4, state: 'sent' }), { status: 201 });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** A failing item's list entry, found by its title line (the name is set apart in monospace). */
const itemTitled = (title: string) =>
  screen
    .getByText((_, element) => element?.tagName === 'P' && element.textContent === title)
    .closest('li')!;

const press = async () => fireEvent.click(await screen.findByRole('button', { name: 'Validate' }));

test('nothing runs until the user presses Validate, which shows it is running', async () => {
  let finish!: (response: Response) => void;
  validation = () => new Promise((resolve) => (finish = resolve));
  renderPanel();
  await screen.findByRole('button', { name: 'Validate' });
  expect(posts).toEqual([]);
  await press();
  expect(screen.getByText('Validating…')).toBeTruthy();
  finish(answer({ ok: true, checked: 4, failed: [] }));
  expect((await screen.findByRole('status')).textContent).toBe('All 4 items are valid.');
});

test('spec scenario: a failing change is listed with its issue and a revise fix', async () => {
  validation = async () =>
    answer({
      ok: true,
      checked: 5,
      failed: [
        {
          id: 'add-login',
          type: 'change',
          issues: [
            { level: 'ERROR', path: 'user-auth/spec.md', message: 'Requirement has no scenario' },
          ],
        },
        {
          id: 'user-auth',
          type: 'spec',
          issues: [{ level: 'WARNING', path: 'overview', message: 'Purpose section is too brief' }],
        },
      ],
    });
  renderPanel();
  await press();
  expect((await screen.findByRole('status')).textContent).toBe(
    '2 of 5 items fail strict validation.',
  );
  const change = itemTitled('Change add-login');
  expect(change.textContent).toContain('ERROR user-auth/spec.md: Requirement has no scenario');
  fireEvent.click(within(change).getByRole('button', { name: 'Ask the agent to fix it' }));
  const spec = itemTitled('Spec user-auth');
  fireEvent.click(within(spec).getByRole('button', { name: 'Ask the agent to fix it' }));
  await waitFor(() => expect(posts).toHaveLength(3));
  expect(posts.slice(1)).toEqual([
    {
      url: '/api/requests',
      body: {
        kind: 'revise',
        change: 'add-login',
        text: 'Fix these `openspec validate --strict` issues:\n- ERROR user-auth/spec.md: Requirement has no scenario',
      },
    },
    {
      url: '/api/requests',
      body: {
        kind: 'other',
        change: null,
        text:
          'Fix these `openspec validate --strict` issues in the spec user-auth (openspec/specs/user-auth/spec.md):\n' +
          '- WARNING overview: Purpose section is too brief',
      },
    },
  ]);
  expect(await within(change).findByText('Sent to the agent as request #4.')).toBeTruthy();
});

test('a run that fails shows the CLI output', async () => {
  validation = async () =>
    answer({ ok: false, error: 'openspec validate exited with code 2', output: 'boom' });
  renderPanel();
  await press();
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Validation failed to run: openspec validate exited with code 2',
  );
  expect(screen.getByText('boom')).toBeTruthy();
});

test('spec scenario: without the OpenSpec CLI, Validate is not offered and install guidance shows', async () => {
  renderPanel(false);
  expect(await screen.findByText(INSTALL_LINE)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Validate' })).toBeNull();
});
