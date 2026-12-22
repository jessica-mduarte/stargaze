import { useContext, useState } from 'preact/hooks';
import { useLanes } from '../api/hooks';
import { postJson } from '../api/post';
import type { AgentRequest, Question } from '../api/types';
import { type Consent, useGate } from './gate-notice';
import { laneName } from './lane-name';
import { RequestForm } from './requests';
import { isRunning, PanelContext } from './session';

/*
 * A paused implement request (add-design-handoff): what the agent said, and the steps the user can
 * take, in their order: discuss it with the planning model, have the decision written into the
 * plan, continue. Each step is the user's click; the one that comes next stands out.
 */

export const DECISION_TEXT = 'Write what we decided into the plan. Write no code.';

const button = 'rounded-md border border-border px-2 py-0.5';
const primary = 'rounded-md border border-accent bg-accent px-2 py-0.5 text-accent-contrast';

/** A message longer than this is shortened, with "Show all". */
const SHORT_CHARS = 220;
const SHORT_LINES = 3;

/** The question of a popup with its choices, as the text of a discussion. */
export function questionText(questions: Question[]): string {
  return questions
    .map(({ question, options }) =>
      [
        question,
        ...options.map(
          ({ label, description }) => `- ${label}${description ? `: ${description}` : ''}`,
        ),
      ].join('\n'),
    )
    .join('\n\n');
}

function Message({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const long = text.length > SHORT_CHARS || text.split('\n').length > SHORT_LINES;
  return (
    <blockquote class="border-l-2 border-border pl-2">
      <p class={`whitespace-pre-wrap break-words ${long && !all ? 'line-clamp-3' : ''}`}>
        {long && !all ? text.replace(/\n{2,}/g, '\n') : text}
      </p>
      {long && (
        <button type="button" class="text-text-muted underline" onClick={() => setAll(!all)}>
          {all ? 'Show less' : 'Show all'}
        </button>
      )}
    </blockquote>
  );
}

/** The conversation of the discussion, while it still runs. */
function useTalk({ discussion }: AgentRequest): string | undefined {
  const talk = useLanes()?.find((lane) => lane.id === discussion?.lane);
  const alive = talk && isRunning(talk.session) && talk.session.startedAt === discussion?.session;
  return alive ? talk.id : undefined;
}

/**
 * The buttons of a paused request's top line: cancel it, and open its conversations. The steps
 * that move the work on are below the message.
 */
export function PausedLinks({ request }: { request: AgentRequest }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { openLane } = useContext(PanelContext);
  const talk = useTalk(request);
  const lane = request.delegated?.part?.lane ?? request.part?.lane ?? request.lane;
  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await postJson(`/api/requests/${request.id}/cancel`, {});
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span class="ml-auto flex flex-wrap justify-end gap-2">
      <button type="button" class={button} disabled={busy} onClick={() => void cancel()}>
        Cancel
      </button>
      {talk && (
        <button type="button" class={button} onClick={() => openLane(talk)}>
          Open the discussion
        </button>
      )}
      {lane && (
        <button type="button" class={button} onClick={() => openLane(lane)}>
          Open {laneName(lane)}
        </button>
      )}
      {error && (
        <span role="alert" class="basis-full text-warning">
          {error}
        </span>
      )}
    </span>
  );
}

/** The message, the discussion and the steps of a paused request. */
export function PausedRequest({ request }: { request: AgentRequest }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gate = useGate('implement', undefined, {
    label: 'Open the change',
    href: `/changes/${encodeURIComponent(request.change ?? '')}`,
  });
  const resume = async (body = {}) => {
    setBusy(true);
    setError(null);
    try {
      await postJson(`/api/requests/${request.id}/continue`, body);
    } catch (caught) {
      const retry = (consent: Consent) => void resume({ continueAnyway: consent });
      if (!gate.refused(caught, retry)) setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const [form, setForm] = useState<'discuss' | 'decide' | null>(null);
  const { discussion, pauseMessage, planChanged } = request;
  const talk = useTalk(request);
  const alive = talk !== undefined;
  const next = planChanged
    ? 'continue'
    : discussion
      ? 'decide'
      : request.pause === 'unfinished' && pauseMessage
        ? 'discuss'
        : 'continue';
  const look = (step: typeof next) => (next === step ? primary : button);
  const toggle = (name: 'discuss' | 'decide') => setForm(form === name ? null : name);

  return (
    <div class="flex flex-col gap-2" data-paused={request.id}>
      {pauseMessage && <Message text={pauseMessage} />}
      {request.left && request.left.length > 0 && (
        <p class="text-text-muted">Tasks left: {request.left.join(', ')}</p>
      )}
      {(discussion || planChanged) && (
        <p class="text-text-muted">
          {discussion &&
            (discussion.lane
              ? `Discussed in ${laneName(discussion.lane)}${alive ? '' : ', which has ended'}.`
              : `Discussion #${discussion.request} waits for a lane.`)}{' '}
          {planChanged && 'The plan changed since it paused.'}
        </p>
      )}
      <span class="flex flex-wrap gap-2">
        <button
          type="button"
          aria-expanded={form === 'discuss'}
          class={look('discuss')}
          onClick={() => toggle('discuss')}
        >
          Discuss
        </button>
        {discussion && (
          <button
            type="button"
            aria-expanded={form === 'decide'}
            class={look('decide')}
            onClick={() => toggle('decide')}
          >
            Write the decision into the plan
          </button>
        )}
        <button
          type="button"
          class={look('continue')}
          disabled={busy}
          onClick={() => void resume()}
        >
          Continue
        </button>
      </span>
      {gate.notice}
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
      {form === 'discuss' && (
        <div class="rounded-md border border-border-subtle p-2">
          <RequestForm
            kind="explore"
            change={request.change}
            initialText={pauseMessage}
            modelType="planning"
            extra={{ discusses: request.id }}
            onClose={() => setForm(null)}
            onSent={() => setForm(null)}
          />
        </div>
      )}
      {form === 'decide' && (
        <div class="rounded-md border border-border-subtle p-2">
          <RequestForm
            // Another form once the conversation ends: the text no longer says enough.
            key={String(alive)}
            kind="revise"
            change={request.change}
            initialText={alive ? DECISION_TEXT : ''}
            goesTo={talk}
            note={
              alive
                ? undefined
                : 'The conversation of the discussion has ended. Describe the decision.'
            }
            extra={alive ? { decides: request.id } : {}}
            onClose={() => setForm(null)}
            onSent={() => setForm(null)}
          />
        </div>
      )}
    </div>
  );
}
