// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveContext } from '../api/hooks';
import { LiveData } from '../api/live';
import type { ProjectResponse } from '../api/types';
import { GuidedSetupContext } from '../components/guided-setup';
import { HomePage } from './home';
import { DRAFT_KEY, ONBOARDING_FIELDS, OnboardingPage, onboardingText } from './onboarding';

let posts: { url: string; body: { kind: string; text: string } }[];

beforeEach(() => {
  sessionStorage.clear();
  posts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    posts.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ id: 3, kind: 'onboard', state: 'sent' }), {
      status: 201,
    });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const field = (label: string) => screen.getByLabelText(new RegExp(`^${label}`));
const fill = (label: string, value: string) => fireEvent.input(field(label), { target: { value } });
const renderPage = () => render(<OnboardingPage />);
const lastText = () => posts.at(-1)!.body.text;
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send to the agent' }));

test('product and features are required, the rest is optional and says so', () => {
  render(<OnboardingPage />);
  for (const item of ONBOARDING_FIELDS) {
    const label = document.querySelector(`label[for="onboarding-${item.key}"]`)!.textContent;
    expect(label).toBe(item.required ? item.label : `${item.label} (optional)`);
    expect(screen.getByText(item.hint)).toBeTruthy();
  }
  expect(ONBOARDING_FIELDS.filter((item) => item.required).map((item) => item.key)).toEqual([
    'product',
    'features',
  ]);
});

test('spec scenario: features missing, the dashboard asks for them and sends nothing', async () => {
  render(<OnboardingPage />);
  fill('Product', 'A shop for local bakeries.');
  send();
  expect((await screen.findByRole('alert')).textContent).toBe('Describe the features.');
  expect(posts).toEqual([]);
});

test('spec scenario: only the required answers are sent, as headings', async () => {
  render(<OnboardingPage />);
  fill('Product', 'A shop for local bakeries.');
  fill('Features', '- Order bread\n- Pay online');
  send();
  await waitFor(() =>
    expect(posts).toEqual([
      {
        url: '/api/requests',
        body: {
          kind: 'onboard',
          text: '## Product\nA shop for local bakeries.\n\n## Features\n- Order bread\n- Pay online',
        },
      },
    ]),
  );
  expect((await screen.findByRole('status')).textContent).toContain('request #3');
  expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
});

test('every answer is sent in the form order, trimmed', async () => {
  render(<OnboardingPage />);
  for (const item of [...ONBOARDING_FIELDS].reverse()) fill(item.label, ` ${item.key} answer `);
  send();
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]!.body.text).toBe(
    ONBOARDING_FIELDS.map((item) => `## ${item.label}\n${item.key} answer`).join('\n\n'),
  );
});

test('a draft survives a reload of the page', () => {
  const first = render(<OnboardingPage />);
  fill('Stack', 'TypeScript, Node 22, PostgreSQL');
  first.unmount();
  render(<OnboardingPage />);
  expect((field('Stack') as HTMLTextAreaElement).value).toBe('TypeScript, Node 22, PostgreSQL');
});

function renderHome(steering: boolean, setup = { available: false, open: () => {} }) {
  const project: ProjectResponse = {
    name: 'shop',
    store: null,
    steering,
    summary: {
      activeByState: { planning: 0, ready: 0, 'in-progress': 0, complete: 0 },
      tasks: { completed: 0, total: 0 },
      specs: 0,
      requirements: 0,
      archived: 0,
    },
    changes: [],
    warnings: [],
  };
  const live = new LiveData({
    connect: () => ({ onopen: null, onmessage: null, onerror: null, close() {} }),
    fetchJson: async (path) =>
      path === '/api/groups'
        ? { exists: false, groups: [], warnings: [] }
        : path === '/api/requests'
          ? { requests: [] }
          : project,
  });
  render(
    <GuidedSetupContext.Provider value={setup}>
      <LiveContext.Provider value={live}>
        <HomePage />
      </LiveContext.Provider>
    </GuidedSetupContext.Provider>,
  );
}

test('spec scenario: the home page offers the questionnaire while the steering is missing', async () => {
  renderHome(false);
  const link = await screen.findByRole('link', { name: "Set up the project's steering" });
  expect(link.getAttribute('href')).toBe('/onboarding');
});

test('spec scenario: no offer once the steering is written', async () => {
  renderHome(true);
  await screen.findByLabelText('Project summary');
  expect(screen.queryByRole('region', { name: 'Project steering' })).toBeNull();
});

// add-guided-setup: examples, the first change and the shared draft

test('spec scenario: example shown: each field shows its example as text and starts empty', () => {
  renderPage();
  const features = screen.getByRole('textbox', { name: 'Features' }) as HTMLTextAreaElement;
  expect(features.value).toBe('');
  expect(document.getElementById('onboarding-features-example')!.textContent).toContain(
    'Example: - Menu: products with price, photo and daily availability.',
  );
  expect(features.getAttribute('aria-describedby')).toContain('onboarding-features-example');
});

test('onboardingText adds a first change only when one is described', () => {
  const steering = { product: 'Crumb', features: '- Menu' };
  expect(onboardingText(steering)).toBe('## Product\nCrumb\n\n## Features\n- Menu');
  expect(
    onboardingText({
      ...steering,
      'change.problem': 'Customers queue',
      'change.scope': 'Order ahead',
      'change.outOfScope': ' ',
    }),
  ).toBe(
    '## Product\nCrumb\n\n## Features\n- Menu\n\n## First change\n\n' +
      '### Problem\nCustomers queue\n\n### Scope\nOrder ahead',
  );
});

test('the page keeps the dialog draft, notes the first change, and sends only its own fields', async () => {
  sessionStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      product: 'Crumb',
      features: '- Menu',
      stack: 'Node',
      'change.problem': 'Customers queue',
      'change.scope': 'Order ahead',
    }),
  );
  renderPage();
  expect(
    (screen.getByRole('textbox', { name: 'Stack (optional)' }) as HTMLTextAreaElement).value,
  ).toBe('Node');
  expect(screen.getByRole('note').textContent).toContain('is not sent from this page');
  fireEvent.click(screen.getByRole('button', { name: 'Send to the agent' }));
  await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull());
  expect(lastText()).toBe('## Product\nCrumb\n\n## Features\n- Menu\n\n## Stack\nNode');
});

test('in an empty project the steering offer opens the guided setup, beside the page link', async () => {
  const open = vi.fn();
  renderHome(false, { available: true, open });
  fireEvent.click(await screen.findByRole('button', { name: 'Set up step by step' }));
  expect(open).toHaveBeenCalledOnce();
  expect(screen.getByRole('link', { name: 'All questions on one page' }).getAttribute('href')).toBe(
    '/onboarding',
  );
});

test('spec scenario: project with changes: no guided setup, the page link stays', async () => {
  renderHome(false);
  await screen.findByRole('link', { name: "Set up the project's steering" });
  expect(screen.queryByRole('button', { name: 'Set up step by step' })).toBeNull();
});
