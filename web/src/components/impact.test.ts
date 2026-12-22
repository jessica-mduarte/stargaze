import { expect, test } from 'vitest';
import { impactSize } from './impact';

test('impact sizes follow the thresholds', () => {
  const size = (touched: number) =>
    impactSize({ specs: 1, added: touched, modified: 0, removed: 0, renamed: 0 });
  expect([0, 1, 3, 4, 9, 10, 25].map(size)).toEqual([
    'none',
    'small',
    'small',
    'medium',
    'medium',
    'large',
    'large',
  ]);
  expect(impactSize({ specs: 2, added: 1, modified: 1, removed: 1, renamed: 1 })).toBe('medium');
});
