import { expect, test } from 'vitest';
import { diffLines, MAX_CELLS, type DiffLine } from './line-diff';

const compact = (result: DiffLine[] | null) =>
  result?.map((line) => `${{ same: ' ', added: '+', removed: '-' }[line.type]}${line.text}`);

/** Rebuilds both texts from a diff: what every correct diff must satisfy. */
function rebuild(result: DiffLine[]) {
  return {
    before: result.filter((line) => line.type !== 'added').map((line) => line.text),
    after: result.filter((line) => line.type !== 'removed').map((line) => line.text),
  };
}

test('identical texts are all the same lines, numbered on both sides', () => {
  expect(diffLines('a\nb\n', 'a\nb')).toEqual([
    { type: 'same', text: 'a', oldLine: 1, newLine: 1 },
    { type: 'same', text: 'b', oldLine: 2, newLine: 2 },
  ]);
});

test('a changed line shows as removed then added, with line numbers on its own side', () => {
  expect(diffLines('# Design\nUse JSON files.\nEnd', '# Design\nUse SQLite.\nEnd')).toEqual([
    { type: 'same', text: '# Design', oldLine: 1, newLine: 1 },
    { type: 'removed', text: 'Use JSON files.', oldLine: 2 },
    { type: 'added', text: 'Use SQLite.', newLine: 2 },
    { type: 'same', text: 'End', oldLine: 3, newLine: 3 },
  ]);
});

test('insertions and deletions in the middle keep the longest shared run', () => {
  expect(compact(diffLines('a\nb\nc\nd\ne', 'a\nc\nx\nd\ne\nf'))).toEqual([
    ' a',
    '-b',
    ' c',
    '+x',
    ' d',
    ' e',
    '+f',
  ]);
});

test('empty texts and line endings', () => {
  expect(diffLines('', '')).toEqual([]);
  expect(compact(diffLines('', 'a\nb'))).toEqual(['+a', '+b']);
  expect(compact(diffLines('a\r\nb\r\n', 'a\nb'))).toEqual([' a', ' b']);
});

test('random edits always rebuild both texts', () => {
  let seed = 7;
  const random = (max: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % max;
  };
  for (let round = 0; round < 200; round++) {
    const before = Array.from({ length: random(15) }, () => 'abcd'[random(4)]!);
    const after = before.flatMap((line) => {
      const roll = random(6);
      if (roll === 0) return [];
      if (roll === 1) return [line, 'abcd'[random(4)]!];
      return [line];
    });
    const result = diffLines(before.join('\n'), after.join('\n'))!;
    expect(rebuild(result)).toEqual({ before, after });
  }
});

test('texts whose changed middle is too large are not compared', () => {
  const side = Math.ceil(Math.sqrt(MAX_CELLS)) + 1;
  const before = Array.from({ length: side }, (_, index) => `old ${index}`).join('\n');
  const after = Array.from({ length: side }, (_, index) => `new ${index}`).join('\n');
  expect(diffLines(before, after)).toBeNull();
  // A large document with a small edit is fine: the shared start and end are trimmed first.
  const big = Array.from({ length: 5000 }, (_, index) => `line ${index}`);
  const edited = [...big];
  edited[2500] = 'changed';
  expect(
    diffLines(big.join('\n'), edited.join('\n'))!.filter((line) => line.type !== 'same'),
  ).toEqual([
    { type: 'removed', text: 'line 2500', oldLine: 2501 },
    { type: 'added', text: 'changed', newLine: 2501 },
  ]);
});
