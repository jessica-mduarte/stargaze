// @vitest-environment happy-dom
import { render, screen } from '@testing-library/preact';
import { expect, test } from 'vitest';
import { App } from './app';

test('the app renders the home route', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Stargaze' })).toBeTruthy();
});
