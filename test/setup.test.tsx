// @vitest-environment happy-dom
import { render, screen } from '@testing-library/preact';
import { expect, test } from 'vitest';

test('component tests can render Preact into a DOM', () => {
  render(<p>Stargaze</p>);
  expect(screen.getByText('Stargaze').tagName).toBe('P');
});
