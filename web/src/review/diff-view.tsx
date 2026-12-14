import { useMemo } from 'preact/hooks';
import { diffLines, type DiffLine } from './line-diff';

/** Unchanged lines kept around each change; longer unchanged runs are folded. */
const CONTEXT = 3;

type Row = DiffLine | { type: 'fold'; count: number };

/** Keeps changed lines and their context, folding the unchanged runs between them. */
function withContext(lines: DiffLine[]): Row[] {
  const keep = lines.map(() => false);
  lines.forEach((line, index) => {
    if (line.type === 'same') return;
    for (
      let k = Math.max(0, index - CONTEXT);
      k <= Math.min(lines.length - 1, index + CONTEXT);
      k++
    ) {
      keep[k] = true;
    }
  });
  const rows: Row[] = [];
  let folded = 0;
  lines.forEach((line, index) => {
    if (keep[index]) {
      if (folded > 0) rows.push({ type: 'fold', count: folded });
      folded = 0;
      rows.push(line);
    } else folded++;
  });
  if (folded > 0) rows.push({ type: 'fold', count: folded });
  return rows;
}

const ROW_CLASSES = {
  same: '',
  added: 'bg-diff-added',
  removed: 'bg-diff-removed',
};

/** What changed in a document since the snapshot of its last review. */
export function DiffView({
  before,
  after,
  label,
}: {
  before: string;
  after: string;
  label: string;
}) {
  const lines = useMemo(() => diffLines(before, after), [before, after]);
  if (!lines) {
    return (
      <p class="text-text-muted">This document is too large to compare with its last review.</p>
    );
  }
  const added = lines.filter((line) => line.type === 'added').length;
  const removed = lines.filter((line) => line.type === 'removed').length;
  if (added + removed === 0) {
    return <p class="text-text-muted">No changes since the last review ({label}).</p>;
  }
  return (
    <section aria-label="Changes since last review" class="flex flex-col gap-2">
      <p class="text-sm text-text-muted">
        {added} {added === 1 ? 'line' : 'lines'} added, {removed} removed since the last review (
        {label}).
      </p>
      <div class="overflow-x-auto rounded-md border border-border font-mono text-sm">
        {withContext(lines).map((row, index) =>
          row.type === 'fold' ? (
            <div key={index} class="bg-surface-muted px-2 text-text-muted">
              ⋯ {row.count} unchanged {row.count === 1 ? 'line' : 'lines'}
            </div>
          ) : (
            <div
              key={index}
              data-diff={row.type}
              class={`flex gap-2 whitespace-pre-wrap px-2 ${ROW_CLASSES[row.type]}`}
            >
              <span aria-hidden="true" class="w-4 shrink-0 text-text-muted">
                {row.type === 'added' ? '+' : row.type === 'removed' ? '−' : ''}
              </span>
              {row.type !== 'same' && (
                <span class="sr-only">{row.type === 'added' ? 'Added: ' : 'Removed: '}</span>
              )}
              <span>{row.text || ' '}</span>
            </div>
          ),
        )}
      </div>
    </section>
  );
}
