// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/preact';
import { afterEach, expect, test } from 'vitest';
import { PhaseTrack } from './phase-track';

afterEach(cleanup);

const marks = (container: Element) =>
  [...container.querySelectorAll('[data-mark]')].map((mark) => mark.getAttribute('data-mark'));

test('spec scenario: the track for Applying shows three passed, the current, and one later', () => {
  const { container } = render(<PhaseTrack phase="applying" />);
  expect(screen.getByRole('img', { name: 'Phase: Applying, 4 of 5' })).toBeTruthy();
  expect(marks(container)).toEqual(['passed', 'passed', 'passed', 'current', 'later']);
  // Passed marks carry a check, the current one a dot: shape, not only color.
  expect(container.querySelectorAll('[data-mark="passed"] svg[data-icon="check"]')).toHaveLength(3);
  expect(container.querySelector('[data-mark="later"]')?.children).toHaveLength(0);
});

test('the track labels every phase and emphasizes the current one', () => {
  const { container } = render(<PhaseTrack phase="applying" />);
  const labels = [...container.querySelectorAll('li')].map((item) => item.textContent);
  expect(labels).toEqual(['Planning', 'In review', 'Approved', 'Applying', 'Ready to archive']);
  const current = container.querySelector('li[data-phase="applying"] span[aria-hidden]');
  expect(current?.className).toContain('font-semibold');
});

test('the first and last phases have nothing passed or nothing later', () => {
  const { container } = render(<PhaseTrack phase="planning" />);
  expect(marks(container)).toEqual(['current', 'later', 'later', 'later', 'later']);
  cleanup();
  const last = render(<PhaseTrack phase="ready-to-archive" />);
  expect(marks(last.container)).toEqual(['passed', 'passed', 'passed', 'passed', 'current']);
});
