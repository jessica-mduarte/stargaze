// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { type EventSourceLike, LiveData } from '../api/live';
import type { AgentRequest, SectionProgress, Task } from '../api/types';
import { RequestForm, RequestList } from './requests';
import { PanelContext } from './session';

/* Delegating an implement request, and a delegated one in the list (add-task-delegation 3.2, 3.3). */

let gets: Record<string, unknown>;
let posts: { url: string; body: Record<string, unknown> }[];

const LANES = [
  { id: 'lane-1', agent: 'claude', model: 'opus' },
  { id: 'lane-2', agent: 'claude', model: 'sonnet' },
  { id: 'lane-3', agent: 'claude', model: 'haiku' },
];
const task = (id: string | null, section: string | null, done = false): Task => ({
  file: 'tasks.md',
  line: 1,
  marker: done ? 'x' : '',
  done,
  inProgress: false,
  id,
  text: `Do ${id ?? 'it'}`,
  level: 0,
  section,
});
const TASKS = [
  task('1.1', '1. Setup', true),
  task('2.1', '2. Server', true),
  task('2.2', '2. Server'),
  task('2.3', '2. Server'),
  task(null, '3. Docs'),
  task('4.1', '4. Check'),
];
const SECTIONS = ['1. Setup', '2. Server', '3. Docs', '4. Check'].map((heading) => ({
  heading,
})) as SectionProgress[];

function request(fields: Partial<AgentRequest>): AgentRequest {
  return {
    id: 6,
    kind: 'implement',
    change: 'add-login',
    text: '',
    options: { delegate: { lane: 'lane-1' } },
    state: 'queued',
    order: 6,
    scope: ['code'],
    createdAt: '2026-12-22T10:00:00.000Z',
    ...fields,
  };
}

const openLane = vi.fn();
function show(children: ComponentChildren) {
  const live = new LiveData({
    connect: () =>
      ({ onopen: null, onmessage: null, onerror: null, close() {} }) as unknown as EventSourceLike,
    fetchJson: async (path) => {
      if (path.startsWith('/api/session/')) return { state: 'none', entries: [] };
      if (!(path in gets)) throw new Error(`unexpected GET ${path}`);
      return gets[path];
    },
  });
  live.start();
  return render(
    <LiveContext.Provider value={live}>
      <PanelContext.Provider value={{ open: false, setOpen: () => {}, lane: null, openLane }}>
        {children}
      </PanelContext.Provider>
    </LiveContext.Provider>,
  );
}
const form = (tasks = TASKS) =>
  show(<RequestForm kind="implement" change="add-login" sections={SECTIONS} tasks={tasks} />);

beforeEach(() => {
  gets = {
    '/api/lanes': { defined: true, lanes: LANES },
    '/api/models/defaults': {},
    '/api/agent': { connected: false, connectedAt: null, waiting: false },
  };
  posts = [];
  openLane.mockClear();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    posts.push({ url: String(input), body: JSON.parse(String(init?.body ?? '{}')) });
    return new Response(JSON.stringify(request({})), { status: 201 });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const split = async () =>
  fireEvent.click(await screen.findByRole('radio', { name: 'Choose who does what' }));
const lane = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });
const give = (name: string, value: string) => fireEvent.change(lane(name), { target: { value } });
const shown = (name: string) => lane(name).selectedOptions[0]!.textContent;
const sent = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Send to agent' }));
  await waitFor(() => expect(posts.some((post) => post.url === '/api/requests')).toBe(true));
  return posts.find((post) => post.url === '/api/requests')!.body;
};

// 3.2 The form

test('one agent for everything is chosen at first, and is sent as before', async () => {
  form();
  const one = await screen.findByRole<HTMLInputElement>('radio', {
    name: 'One agent for everything',
  });
  expect(one.checked).toBe(true);
  expect(screen.queryByRole('list', { name: 'Sections' })).toBeNull();
  expect(await sent()).toEqual({ kind: 'implement', change: 'add-login', text: '' });
});

test('spec scenario: by section, with inherited lanes, the parts and the token note', async () => {
  form();
  await split();
  // Finished sections are not offered, and the others show the lane they inherit.
  const items = within(screen.getByRole('list', { name: 'Sections' })).getAllByRole('listitem');
  expect(items).toHaveLength(3);
  expect(shown('Lane for 2. Server')).toBe('Lane 1 · opus');
  expect(screen.getByText('Everything goes to Lane 1.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/^Whole change/), { target: { value: 'lane-3' } });
  expect(shown('Lane for 2. Server')).toBe('Lane 3 · haiku');
  give('Lane for 3. Docs', 'lane-2');
  expect(screen.getByText(/^3 parts in 2 lanes, one after another\. .*more tokens/)).toBeTruthy();
  expect(await sent()).toEqual({
    kind: 'implement',
    change: 'add-login',
    text: '',
    delegate: { lane: 'lane-3', sections: { '3. Docs': 'lane-2' }, tasks: {} },
  });
});

test("spec scenario: by task, a task takes its section's lane until it gets its own", async () => {
  form();
  await split();
  give('Lane for 2. Server', 'lane-2');
  fireEvent.click(screen.getByRole('button', { name: '2. Server' }));
  // Done tasks are not offered.
  const tasks = within(screen.getByRole('list', { name: 'Tasks: 2. Server' }));
  expect(tasks.getAllByRole('listitem')).toHaveLength(2);
  expect(shown('Lane for Task 2.3')).toBe('Lane 2 · sonnet');
  give('Lane for Task 2.3', 'lane-3');
  // Tasks without numbers cannot be given one by one.
  expect(screen.queryByRole('button', { name: '3. Docs' })).toBeNull();
  expect((await sent()).delegate).toEqual({
    lane: 'lane-1',
    sections: { '2. Server': 'lane-2' },
    tasks: { '2.3': 'lane-3' },
  });
});

test('a choice can be taken back, and one after the last section is not sent', async () => {
  form();
  await split();
  give('Lane for 2. Server', 'lane-2');
  give('Lane for 2. Server', '');
  give('Lane for 4. Check', 'lane-3');
  fireEvent.change(screen.getByLabelText(/^How far/), { target: { value: '3. Docs' } });
  expect(screen.queryByRole('combobox', { name: 'Lane for 4. Check' })).toBeNull();
  expect(screen.getByText('Everything goes to Lane 1.')).toBeTruthy();
  expect(await sent()).toMatchObject({
    section: '3. Docs',
    delegate: { lane: 'lane-1', sections: {}, tasks: {} },
  });
});

test('spec scenario: with one lane there is no delegation', async () => {
  gets['/api/lanes'] = { defined: true, lanes: LANES.slice(0, 1) };
  form();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByText('Who does it')).toBeNull();
});

test('spec scenario: work that cannot be named says why, and can still be sent to one agent', async () => {
  form([task(null, null), ...TASKS]);
  expect(
    await screen.findByText(/cannot be split.*"Do it" needs a number or a section/),
  ).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(await sent()).not.toHaveProperty('delegate');
});

// 3.3 The list

const PART = { lane: 'lane-2', sections: ['2. Server'], tasks: ['3.1'] };
const delegated = { completed: 4, total: 9, part: { ...PART, model: 'Sonnet 5.6' } };
const text = () => document.querySelector('[data-request="6"]')!.textContent;
const buttons = () => screen.queryAllByRole('button').map((button) => button.textContent);

test('spec scenario: the running part with its lane, model, tasks and the progress', async () => {
  show(<RequestList requests={[request({ state: 'sent', delegated })]} />);
  await waitFor(() =>
    expect(text()).toContain('Lane 2 · Sonnet 5.6, section 2. Server and task 3.1'),
  );
  expect(text()).toContain('4 of 9 tasks done');
  expect(text()).not.toContain('Next:');
  expect(buttons()).toEqual([]);
});

test.each<[NonNullable<AgentRequest['waiting']>, string]>([
  [
    { reason: 'lane-busy', lane: 'lane-2', requests: [5] },
    'Waits for Lane 2, which works on request #5',
  ],
  [{ reason: 'lane-busy', lane: 'lane-2', requests: [] }, 'Waits for Lane 2 to be free'],
  [{ reason: 'lane-missing', lane: 'lane-9' }, 'Lane 9 no longer exists'],
  [{ reason: 'wait-agent' }, 'an agent running stargaze request wait serves the queue'],
])('a next part that waits: %o', (waiting, reason) => {
  show(<RequestList requests={[request({ waiting, delegated })]} />);
  expect(text()).toContain(reason);
  expect(text()).toContain('Next: ');
  expect(buttons()).toEqual(['Cancel']);
});

test('spec scenario: a stopped lane can be started from the request', async () => {
  const waiting = { reason: 'lane-stopped', lane: 'lane-2' } as const;
  show(<RequestList requests={[request({ waiting, delegated })]} />);
  expect(text()).toContain('Lane 2 is not running');
  fireEvent.click(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(posts.at(-1)?.url).toBe('/api/requests/6/start-lane'));
});

test.each([
  ['unfinished', 'Needs revision', 'The agent stopped with work left. Still open: 2.2.'],
  ['stopped', 'Needs revision', 'The turn was stopped. Still open: 2.2.'],
  ['restarted', 'Needs revision', 'The dashboard was stopped while the agent worked.'],
  ['failed', 'Problem found', 'The agent failed.'],
  ['unclear', 'Problem found', 'check the numbers and headings in the tasks file'],
] as const)('paused as %s: %s, with Continue and Cancel', async (pause, kind, reason) => {
  const part = { ...PART, within: ['2.2'] };
  show(
    <RequestList
      requests={[
        request({ state: 'paused', pause, part, delegated: { ...delegated, left: ['2.2'] } }),
      ]}
    />,
  );
  expect(screen.getByText('Paused')).toBeTruthy();
  expect(screen.getByText(kind)).toBeTruthy();
  expect(text()).toContain(reason);
  expect(buttons()).toEqual(['Cancel', 'Open Lane 2', 'Discuss', 'Continue']);
  fireEvent.click(screen.getByRole('button', { name: 'Open Lane 2' }));
  expect(openLane).toHaveBeenCalledWith('lane-2');
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(posts.at(-1)?.url).toBe('/api/requests/6/continue'));
});
