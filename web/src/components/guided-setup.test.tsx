// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GuidedSetup } from './guided-setup';
import { DRAFT_KEY, onboardingText } from './onboarding-fields';

let posts: { url: string; body: { kind: string; text: string } }[];
let onClose: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  sessionStorage.clear();
  posts = [];
  onClose = vi.fn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    posts.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ id: 5, kind: 'onboard', state: 'sent' }), {
      status: 201,
    });
  });
  render(<GuidedSetup onClose={onClose} />);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const dialog = () => screen.getByRole('dialog', { name: 'Set up step by step' });
const fill = (label: string, value: string) =>
  fireEvent.input(within(dialog()).getByLabelText(new RegExp(`^${label}`)), {
    target: { value },
  });
const press = (name: string) => fireEvent.click(within(dialog()).getByRole('button', { name }));
const heading = () => within(dialog()).getByRole('heading', { level: 2 }).textContent;
const stepLine = () => within(dialog()).getByText(/^Step \d of 4$/).textContent;

function stepOne() {
  fill('Product', 'Crumb, order ahead for a bakery.');
  fill('Features', '- Menu\n- Order ahead');
  press('Next');
}

test('spec scenario: features missing: Next asks for them and stays on the step', () => {
  expect(stepLine()).toBe('Step 1 of 4');
  fill('Product', 'Crumb');
  press('Next');
  expect(within(dialog()).getByRole('alert').textContent).toBe('Describe the features.');
  expect(heading()).toBe('Product and features');
});

test('the four steps, with Back, and every field shows its example', () => {
  expect(within(dialog()).getByText(/^Example: - Menu: products/)).toBeTruthy();
  stepOne();
  expect([stepLine(), heading()]).toEqual(['Step 2 of 4', 'Technical choices']);
  expect(within(dialog()).getByText(/^Example: TypeScript, Node 22/)).toBeTruthy();
  press('Next');
  expect([stepLine(), heading()]).toEqual(['Step 3 of 4', 'The first change']);
  expect(within(dialog()).getByText(/^Example: Customers queue at busy hours/)).toBeTruthy();
  press('Back');
  expect(heading()).toBe('Technical choices');
});

test('spec scenario: first change skipped: Next with it empty shows the summary', () => {
  stepOne();
  press('Next');
  press('Next');
  expect([stepLine(), heading()]).toEqual(['Step 4 of 4', 'Summary']);
  const change = within(dialog()).getByRole('region', { name: 'The first change' });
  expect(within(change).queryByRole('textbox')).toBeNull();
  expect(within(change).getAllByText('Not given')).toHaveLength(4);
});

test('spec scenario: problem without scope: the dialog asks for the scope', () => {
  stepOne();
  press('Next');
  fill('Problem', 'Customers queue');
  press('Next');
  expect(within(dialog()).getByRole('alert').textContent).toBe('Describe the scope.');
  expect(heading()).toBe('The first change');
});

test('spec scenario: edit in the summary: the changed answer is sent, as the page would send it', async () => {
  stepOne();
  fill('Stack', 'Node');
  press('Next');
  fill('Problem', 'Customers queue');
  fill('Scope', 'Order ahead');
  press('Next');
  fill('Stack', 'Node 22, PostgreSQL');
  press('Testing: not given. Add it');
  fill('Testing', 'Unit tests');
  press('Send to the agent');
  await waitFor(() => expect(posts).toHaveLength(1));
  const answers = {
    product: 'Crumb, order ahead for a bakery.',
    features: '- Menu\n- Order ahead',
    stack: 'Node 22, PostgreSQL',
    testing: 'Unit tests',
    'change.problem': 'Customers queue',
    'change.scope': 'Order ahead',
  };
  expect(posts[0]).toEqual({
    url: '/api/requests',
    body: { kind: 'onboard', text: onboardingText(answers) },
  });
  expect(posts[0]!.body.text).toContain('## Stack\nNode 22, PostgreSQL');
  expect(posts[0]!.body.text).toContain('## First change\n\n### Problem\nCustomers queue');
  expect((await within(dialog()).findByRole('status')).textContent).toContain('Request #5.');
  expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
});

test('spec scenario: closed before sending: the draft keeps every answer', () => {
  stepOne();
  fill('Architecture', 'Modular monolith');
  press('Next');
  press('Close');
  expect(onClose).toHaveBeenCalled();
  expect(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).toMatchObject({
    product: 'Crumb, order ahead for a bakery.',
    architecture: 'Modular monolith',
  });
  expect(posts).toEqual([]);
});
