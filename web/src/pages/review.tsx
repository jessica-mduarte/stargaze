import type { ComponentChildren } from 'preact';
import { useContext, useRef, useState } from 'preact/hooks';
import { LiveContext, useApi } from '../api/hooks';
import { postJson } from '../api/post';
import type { ReviewRound, ReviewScope, ReviewsResponse, ScopeSummary } from '../api/types';
import { ReviewBadge } from '../components/review';
import type { Annotate, LineRange } from '../markdown/markdown';

/*
 * Reviewing a document of an active change: comment buttons on its rendered blocks and a
 * panel to approve or request changes, for the whole change or the document's artifact.
 * Comments are saved on the scope's pending round right away, so they are not lost on a
 * reload, and the next decision on that scope includes them.
 */

const QUOTE_LENGTH = 120;

export interface DocumentReview {
  annotate: Annotate;
  panel: ComponentChildren;
  /** The document as the latest decision that covered it saw it, if any. */
  baseline?: { content: string; label: string };
}

/** Review tools for `file` (relative to the change folder) of active change `changeId`. */
export function useDocumentReview(changeId: string, file: string): DocumentReview {
  const path = `/api/changes/${encodeURIComponent(changeId)}/reviews`;
  const reviews = useApi<ReviewsResponse>(path);
  const live = useContext(LiveContext);
  const [scopeType, setScopeType] = useState<ReviewScope['type']>('change');
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const data = reviews.data;
  const artifact = data
    ? Object.entries(data.artifacts).find(([, summary]) => summary.files.includes(file))?.[0]
    : undefined;
  const scope: ReviewScope =
    scopeType === 'artifact' && artifact ? { type: 'artifact', artifact } : { type: 'change' };
  const summary: ScopeSummary | undefined =
    scope.type === 'change' ? data?.change : data?.artifacts[scope.artifact!];
  const pending = data ? findPending(data.rounds, scope) : null;
  const baseline = data ? findBaseline(data.rounds, file) : undefined;

  const send = async (action: 'decision' | 'comment', body: unknown): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await postJson(`${path}/${action}`, body);
      // The live stream also reports it; fetching now shows the result without waiting.
      live?.refetch((candidate) => candidate === path);
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const decide = async (status: 'approved' | 'changes-requested') => {
    const text = message.trim();
    if (status === 'changes-requested' && !text && !pending?.comments.length) {
      setError('Add a message or a comment before requesting changes.');
      return;
    }
    if (await send('decision', { scope, status, ...(text ? { message: text } : {}) })) {
      setMessage('');
    }
  };

  const annotate: Annotate = (range, content) => {
    const key = `${range.start}-${range.end}`;
    return (
      <CommentAnchor
        range={range}
        open={open === key}
        busy={busy}
        onOpen={() => setOpen(key)}
        onCancel={() => setOpen(null)}
        onSubmit={async (quote, text) => {
          const comment = { file, startLine: range.start, endLine: range.end, quote, text };
          if (await send('comment', { scope, comment })) setOpen(null);
        }}
      >
        {content}
      </CommentAnchor>
    );
  };

  const panel = (
    <section aria-label="Review" class="flex flex-col gap-3 rounded-md border border-border p-3">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="font-semibold">Review</h2>
        {summary && <ReviewBadge state={summary.state} />}
      </div>
      {summary?.state === 'stale' && (
        <p class="text-sm text-text-muted">
          Changed since approval: <span class="font-mono">{summary.changedFiles.join(', ')}</span>
        </p>
      )}
      {artifact && (
        <fieldset class="flex flex-wrap gap-4 text-sm">
          <legend class="sr-only">Scope</legend>
          <label class="flex items-center gap-1">
            <input
              type="radio"
              name="review-scope"
              checked={scope.type === 'change'}
              onChange={() => setScopeType('change')}
            />
            Whole change
          </label>
          <label class="flex items-center gap-1">
            <input
              type="radio"
              name="review-scope"
              checked={scope.type === 'artifact'}
              onChange={() => setScopeType('artifact')}
            />
            This artifact ({artifact})
          </label>
        </fieldset>
      )}
      {pending && pending.comments.length > 0 && (
        <div class="flex flex-col gap-1 text-sm">
          <h3 class="text-text-muted">Comments for the next decision</h3>
          <ul aria-label="Pending comments" class="flex flex-col gap-1">
            {pending.comments.map((comment, index) => (
              <li key={index}>
                <code class="font-mono text-text-muted">
                  {comment.file}:{comment.startLine}
                </code>{' '}
                — “{comment.quote}” — {comment.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      <label class="flex flex-col gap-1 text-sm">
        Message
        <textarea
          rows={2}
          value={message}
          onInput={(event) => setMessage(event.currentTarget.value)}
          class="rounded-md border border-border p-2"
        />
      </label>
      <div class="flex flex-wrap gap-2 text-sm">
        <button
          type="button"
          disabled={busy || !data}
          onClick={() => void decide('approved')}
          class="rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
        >
          Approve
        </button>
        <button
          type="button"
          disabled={busy || !data}
          onClick={() => void decide('changes-requested')}
          class="rounded-md border border-border px-3 py-1"
        >
          Request changes
        </button>
      </div>
      {(error ?? reviews.error) && (
        <p role="alert" class="text-sm text-warning">
          {error ?? `Could not load reviews: ${reviews.error}`}
        </p>
      )}
    </section>
  );

  return { annotate, panel, baseline };
}

/** The snapshot of `file` in the newest decided round that covered it, whatever its scope. */
function findBaseline(rounds: ReviewRound[], file: string): DocumentReview['baseline'] {
  for (let index = rounds.length - 1; index >= 0; index--) {
    const round = rounds[index]!;
    const snapshot =
      round.status === 'pending' ? undefined : round.files.find((f) => f.path === file);
    if (snapshot) {
      const what = round.status === 'approved' ? 'approved' : 'changes requested';
      return {
        content: snapshot.content,
        label: `${what} on ${round.decidedAt?.slice(0, 10) ?? '?'}`,
      };
    }
  }
  return undefined;
}

function findPending(rounds: ReviewRound[], scope: ReviewScope): ReviewRound | null {
  for (let index = rounds.length - 1; index >= 0; index--) {
    const round = rounds[index]!;
    if (
      round.status === 'pending' &&
      round.scope.type === scope.type &&
      (scope.type === 'change' || round.scope.artifact === scope.artifact)
    ) {
      return round;
    }
  }
  return null;
}

/** A rendered block with a comment button, and the comment form once it is opened. */
function CommentAnchor({
  range,
  open,
  busy,
  onOpen,
  onCancel,
  onSubmit,
  children,
}: {
  range: LineRange;
  open: boolean;
  busy: boolean;
  onOpen: () => void;
  onCancel: () => void;
  onSubmit: (quote: string, text: string) => Promise<void>;
  children: ComponentChildren;
}) {
  const content = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const where =
    range.start === range.end ? `line ${range.start}` : `lines ${range.start}–${range.end}`;
  const submit = async (event: Event) => {
    event.preventDefault();
    if (!text.trim()) return;
    await onSubmit(quoteOf(content.current?.textContent ?? ''), text.trim());
    setText('');
  };
  return (
    <div class="group relative">
      <div ref={content}>{children}</div>
      <button
        type="button"
        aria-label={`Comment on ${where}`}
        onClick={onOpen}
        class="absolute right-0 top-0 rounded-sm border border-border bg-surface px-1 text-xs text-text-muted opacity-0 group-hover:opacity-100 focus:opacity-100"
      >
        Comment
      </button>
      {open && (
        <form
          aria-label={`Comment on ${where}`}
          onSubmit={(event) => void submit(event)}
          class="mt-2 flex flex-col gap-2 rounded-md border border-border p-2 text-sm"
        >
          <textarea
            aria-label="Comment"
            rows={2}
            value={text}
            onInput={(event) => setText(event.currentTarget.value)}
            class="rounded-md border border-border p-2"
          />
          <div class="flex gap-2">
            <button
              type="submit"
              disabled={busy || !text.trim()}
              class="rounded-md border border-accent bg-accent px-2 py-0.5 text-accent-contrast"
            >
              Add comment
            </button>
            <button
              type="button"
              onClick={onCancel}
              class="rounded-md border border-border px-2 py-0.5"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** The commented text as shown, on one line and shortened. */
function quoteOf(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > QUOTE_LENGTH ? `${flat.slice(0, QUOTE_LENGTH - 1)}…` : flat;
}
