// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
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

// A system color setting that the test can change, as the OS would.
function fakeSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    get matches() {
      return dark;
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  return (next: boolean) => {
    dark = next;
    for (const listener of listeners) listener();
  };
}

describe('while the dashboard is open', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('starts in the mode set before load and offers the other one', () => {
    fakeSystem(false);
    document.documentElement.setAttribute('data-theme', 'dark');
    render(<ColorModeToggle />);
    expect(screen.getByRole('switch', { name: 'Dark mode' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('switch'));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  test('follows the system setting live until the user chooses', () => {
    const setSystem = fakeSystem(false);
    render(<ColorModeToggle />);
    act(() => setSystem(true));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    act(() => setSystem(false));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  test('a choice stops following the system setting', () => {
    const setSystem = fakeSystem(false);
    render(<ColorModeToggle />);
    fireEvent.click(screen.getByRole('switch'));
    act(() => setSystem(false));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
