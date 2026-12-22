// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/preact';
import { afterEach, describe, expect, test } from 'vitest';
import { ICON_PATHS } from './icons';
import {
  ARTIFACT_STATES,
  GATE_SKIPPED,
  PHASE_STATES,
  DELTA_STATES,
  MEMBER_STATES,
  REVIEW_STATES,
  StateMark,
  type StateLook,
} from './states';

afterEach(cleanup);

const REGISTRY: [string, Record<string, StateLook>][] = [
  ['phase', PHASE_STATES],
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

test('phases look the same as group members in those phases', () => {
  for (const phase of Object.keys(PHASE_STATES) as (keyof typeof PHASE_STATES)[]) {
    expect(MEMBER_STATES[phase]).toBe(PHASE_STATES[phase]);
  }
});

test('phases are listed in workflow order with the hues and icons of the design', () => {
  expect(
    Object.entries(PHASE_STATES).map(([phase, look]) => [phase, look.label, look.icon, look.ink]),
  ).toEqual([
    ['planning', 'Planning', 'pencil', 'text-ink-violet'],
    ['in-review', 'In review', 'scan-eye', 'text-ink-cyan'],
    ['approved', 'Approved', 'badge-check', 'text-ink-blue'],
    ['applying', 'Applying', 'loader-circle', 'text-ink-amber'],
    ['ready-to-archive', 'Ready to archive', 'circle-check', 'text-ink-green'],
  ]);
});

test('the gate skipped mark is an outline badge with a warning icon', () => {
  const { container } = render(<StateMark look={GATE_SKIPPED} />);
  expect(container.textContent).toBe('Gate skipped');
  expect(container.querySelector('svg[data-icon="triangle-alert"]')).toBeTruthy();
  expect(GATE_SKIPPED.badge).not.toMatch(/bg-/);
});
