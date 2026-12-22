// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type { AgentRequest } from '../api/types';
import { AgentChoiceProvider } from './agent-choice';
import { NEW_CHANGE_KEY, NewChangeDialog } from './new-change-dialog';
import { PROPOSE_FIELDS } from './requests';

let posts: { text: string }[];
let answer: { status: number; body: unknown };
let sent: AgentRequest[];

const GETS: Record<string, unknown> = {
  '/api/agents': { agents: [{ id: 'claude', name: 'Claude Code', installed: true }] },
  '/api/agent': { connected: false, connectedAt: null, waiting: false },
  '/api/lanes': { defined: false, lanes: [] },
  '/api/models/defaults': { planning: { agent: 'claude', model: 'opus' } },
};
const MODELS = { models: { claude: [{ id: 'opus', name: 'Opus 5.6' }] } };

function Page() {
  const live = useState(() => new LiveData({ fetchJson: async (path) => GETS[path] }))[0];
  return (
    <LiveContext.Provider value={live}>
      <AgentChoiceProvider folder="/work/shop">
        <Popup />
      </AgentChoiceProvider>
    </LiveContext.Provider>
  );
}

function Popup() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <NewChangeDialog
        open={open}
        onClose={() => setOpen(false)}
        onSent={(request) => sent.push(request)}
      />
    </>
  );
}

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Open' }));
const dialog = () => screen.queryByRole('dialog', { name: 'New change' });
const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement;
const fill = (name: string, value: string) => fireEvent.input(field(name), { target: { value } });
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send to agent' }));

beforeEach(() => {
  sessionStorage.clear();
  posts = [];
  sent = [];
  answer = { status: 201, body: { id: 7, state: 'sent' } };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (input === '/api/models') return new Response(JSON.stringify(MODELS), { status: 200 });
    posts.push(JSON.parse(String(init?.body)) as { text: string });
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('opens as a modal on Problem, required fields first, with their hints above and the optional ones inside', () => {
  const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
  render(<Page />);
  expect(dialog()).toBeNull();
  open();
  expect(dialog()).toBeTruthy();
  expect(showModal).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(field('Problem'));
  expect([...document.querySelectorAll('label')].map((label) => label.textContent)).toEqual([
    'Problem',
    'Scope',
    'Out of scope (optional)',
    'Constraints (optional)',
  ]);
  for (const { hint, label, required } of PROPOSE_FIELDS) {
    expect(Boolean(screen.queryByText(hint))).toBe(required);
    expect(field(required ? label : `${label} (optional)`).placeholder).toBe(required ? '' : hint);
  }
  // The guided setup's examples are about its own fictional project.
  expect(screen.queryByText(/^Example/)).toBeNull();
});

test.each([
  ['Cancel', () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))],
  ['the close button', () => fireEvent.click(screen.getByRole('button', { name: 'Close' }))],
  // Escape: the browser closes a modal dialog itself, then sends its close event.
  ['Escape', () => (dialog() as HTMLDialogElement).close()],
])('%s closes it without sending, and the text is there again', async (_name, close) => {
  render(<Page />);
  open();
  fill('Problem', 'No export');
  close();
  await waitFor(() => expect(dialog()).toBeNull());
  expect(posts).toEqual([]);
  open();
  expect(field('Problem').value).toBe('No export');
});

test('unsent text survives a reload', () => {
  render(<Page />);
  open();
  fill('Scope', 'CSV export');
  cleanup();
  render(<Page />);
  open();
  expect(field('Scope').value).toBe('CSV export');
});

test('spec scenario: a new change without a problem or a scope sends nothing', async () => {
  render(<Page />);
  open();
  send();
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Describe the problem and the scope.',
  );
  fill('Problem', 'x');
  send();
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Describe the scope.'));
  expect(posts).toEqual([]);
});

test('sends every filled field as a heading, in order, then closes and starts empty', async () => {
  render(<Page />);
  open();
  fill('Constraints (optional)', ' Keep the API unchanged ');
  fill('Scope', 'CSV export');
  fill('Problem', 'No export');
  send();
  await waitFor(() => expect(dialog()).toBeNull());
  expect(posts).toEqual([
    {
      kind: 'propose',
      change: null,
      text: '## Problem\nNo export\n\n## Scope\nCSV export\n\n## Constraints\nKeep the API unchanged',
    },
  ]);
  expect(sent).toEqual([{ id: 7, state: 'sent' }]);
  expect(sessionStorage.getItem(NEW_CHANGE_KEY)).toBeNull();
  open();
  expect(field('Problem').value).toBe('');
});

test('a failed send keeps the popup open with the error and the text', async () => {
  answer = { status: 500, body: { error: 'Disk full' } };
  render(<Page />);
  open();
  fill('Problem', 'No export');
  fill('Scope', 'CSV export');
  send();
  expect((await screen.findByRole('alert')).textContent).toBe('Disk full');
  expect(field('Problem').value).toBe('No export');
  expect(field('Scope').value).toBe('CSV export');
  expect(sent).toEqual([]);
});

test('spec scenario: the default for writing specs is shown; another choice is for this request', async () => {
  const fillAndSend = () => {
    fill('Problem', 'p');
    fill('Scope', 's');
    send();
  };
  render(<Page />);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Model: Opus 5.6' }));
  fireEvent.click(screen.getByRole('option', { name: 'Any free lane' }));
  await screen.findByRole('button', { name: 'Model: Any free lane' });
  fillAndSend();
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toMatchObject({ kind: 'propose', model: null });
  await waitFor(() => expect(dialog()).toBeNull());
  open();
  await screen.findByRole('button', { name: 'Model: Opus 5.6' });
  fillAndSend();
  await waitFor(() => expect(posts).toHaveLength(2));
  // Left to the server, which knows the default.
  expect(posts[1]).not.toHaveProperty('model');
});
