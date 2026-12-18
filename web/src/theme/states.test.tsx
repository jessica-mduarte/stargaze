// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/preact';
import { afterEach, describe, expect, test } from 'vitest';
import { ICON_PATHS } from './icons';
import {
  ARTIFACT_STATES,
  CHANGE_STATES,
  DELTA_STATES,
  MEMBER_STATES,
  REVIEW_STATES,
  StateIcon,
  StateMark,
  type StateLook,
} from './states';

afterEach(cleanup);

const REGISTRY: [string, Record<string, StateLook>][] = [
  ['change', CHANGE_STATES],
  ['group member', MEMBER_STATES],
  ['artifact', ARTIFACT_STATES],
  ['delta operation', DELTA_STATES],
  ['review', REVIEW_STATES],
];

const EVERY = REGISTRY.flatMap(([kind, states]) =>
  Object.entries(states).map(([state, look]) => [kind, state, look] as const),
);

describe.each(REGISTRY)('%s states', (_kind, states) => {
  test('each has its own icon and label, so none relies on color alone', () => {
    const looks = Object.values(states);
    expect(new Set(looks.map((look) => look.icon)).size).toBe(looks.length);
    expect(new Set(looks.map((look) => look.label)).size).toBe(looks.length);
  });
});

test.each(EVERY)('the %s state %s renders its icon and label', (_kind, _state, look) => {
  expect(ICON_PATHS[look.icon]).toBeTruthy();
  const { container } = render(<StateMark look={look} />);
  expect(container.textContent).toBe(look.label);
  expect(
    container.querySelector(`svg[data-icon="${look.icon}"]`)?.getAttribute('aria-hidden'),
  ).toBe('true');
});

test('a state icon alone is named for screen readers and uses the state ink', () => {
  const { getByRole, container } = render(<StateIcon look={CHANGE_STATES['in-progress']} />);
  expect(getByRole('img', { name: 'In progress' })).toBeTruthy();
  expect(container.firstElementChild?.className).toContain('text-ink-amber');
});

test('change states look the same as group members in those states', () => {
  for (const state of Object.keys(CHANGE_STATES) as (keyof typeof CHANGE_STATES)[]) {
    expect(MEMBER_STATES[state]).toBe(CHANGE_STATES[state]);
  }
});
