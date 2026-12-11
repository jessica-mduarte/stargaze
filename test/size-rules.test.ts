import { expect, test } from 'vitest';
import { checkDependencies, checkWebJavaScript } from '../scripts/size-rules.ts';

test('approved dependencies pass', () => {
  expect(checkDependencies(['chokidar', 'yaml'], ['yaml', 'chokidar'])).toEqual([]);
});

test('an unapproved dependency fails', () => {
  expect(checkDependencies(['chokidar', 'left-pad'], ['chokidar'])).toEqual([
    'runtime dependency "left-pad" is not approved in size-budget.json',
  ]);
});

test('an approved entry with no dependency fails, so the list stays accurate', () => {
  expect(checkDependencies([], ['open'])).toEqual([
    '"open" is approved in size-budget.json but is not a runtime dependency',
  ]);
});

test('JavaScript within the budget passes and over it fails', () => {
  expect(checkWebJavaScript(40960, 40960)).toEqual([]);
  expect(checkWebJavaScript(40961, 40960)).toEqual([
    'web JavaScript is 40.0 KB gzip, over the 40.0 KB budget',
  ]);
});
