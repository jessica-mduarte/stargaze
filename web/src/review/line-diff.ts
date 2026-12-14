/*
 * A line diff for comparing a reviewed snapshot with the current file. Plan documents are
 * small, so a plain longest-common-subsequence table is enough: the shared start and end
 * are trimmed first, and inputs whose remaining middle is too large are not compared.
 */

export interface DiffLine {
  type: 'same' | 'added' | 'removed';
  text: string;
  /** Line number in the old text (same, removed). */
  oldLine?: number;
  /** Line number in the new text (same, added). */
  newLine?: number;
}

/** Largest LCS table (old middle lines × new middle lines) compared. */
export const MAX_CELLS = 4_000_000;

function lines(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  return normalized === '' ? [] : normalized.split('\n');
}

/** The lines of `before` and `after` as same/removed/added, or null when too large to compare. */
export function diffLines(before: string, after: string): DiffLine[] | null {
  const a = lines(before);
  const b = lines(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (n * m > MAX_CELLS) return null;

  // lengths[i * (m + 1) + j]: LCS length of a[start + i..endA) and b[start + j..endB).
  const width = m + 1;
  const lengths = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lengths[i * width + j] =
        a[start + i] === b[start + j]
          ? lengths[(i + 1) * width + j + 1]! + 1
          : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!);
    }
  }

  const result: DiffLine[] = [];
  const same = (i: number, j: number) =>
    result.push({ type: 'same', text: a[i]!, oldLine: i + 1, newLine: j + 1 });
  for (let k = 0; k < start; k++) same(k, k);
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[start + i] === b[start + j]) {
      same(start + i++, start + j++);
    } else if (i < n && (j === m || lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!)) {
      // On a tie, removed lines come before the added lines that replace them.
      result.push({ type: 'removed', text: a[start + i]!, oldLine: start + ++i });
    } else {
      result.push({ type: 'added', text: b[start + j]!, newLine: start + ++j });
    }
  }
  for (let k = 0; k < a.length - endA; k++) same(endA + k, endB + k);
  return result;
}
