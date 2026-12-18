// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { COLOR_MODE_KEY, ColorModeToggle } from './color-mode';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute('data-theme', 'light');
});
afterEach(cleanup);

test('a switch with the current mode written beside it flips and remembers the mode', () => {
  render(<ColorModeToggle />);
  const toggle = screen.getByRole('switch', { name: 'Dark mode' });
  expect(toggle.getAttribute('aria-checked')).toBe('false');
  expect(screen.getByText('Light mode')).toBeTruthy();

  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  expect(screen.getByText('Dark mode')).toBeTruthy();
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(localStorage.getItem(COLOR_MODE_KEY)).toBe('dark');
});
