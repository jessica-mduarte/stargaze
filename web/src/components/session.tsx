import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { useSession } from '../api/hooks';
import { postJson } from '../api/post';
import type { PromptAnswer, Question, SessionEntry, SessionSnapshot } from '../api/types';
import { usageText } from '../log/usage';
import { Markdown } from '../markdown/markdown';
import { readStored, store } from '../stored';
import { Icon } from '../theme/icons';
import { SESSION_DOTS } from '../theme/states';
import { AgentPicker, agentBody, useAgentChoice } from './agent-choice';
import { AgentStatusLine } from './requests';
import { Switch } from './switch';

/*
 * The dashboard session (design D7): a panel with the conversation, the message box and the
 * prompts the agent is waiting on, plus the session button in the header. The panel opens
 * from every page and is docked on the right, so the page narrows instead of being covered
 * (layout C, add-visual-design).
 */

type Prompt = Extract<SessionEntry, { kind: 'prompt' }>;

const RUNNING: readonly SessionSnapshot['state'][] = ['starting', 'ready', 'busy', 'waiting'];
export const isRunning = (session: SessionSnapshot | undefined) =>
  !!session && RUNNING.includes(session.state);

/** Whether the panel is open, shared by the shell's session line and the panel. */
const PanelContext = createContext<{ open: boolean; setOpen: (open: boolean) => void }>({
  open: false,
  setOpen: () => {},
});

export function SessionPanelProvider({ children }: { children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return <PanelContext.Provider value={{ open, setOpen }}>{children}</PanelContext.Provider>;
}

const button = 'rounded-md border border-border px-2 py-0.5';
const primary = 'rounded-md border border-accent bg-accent px-2 py-0.5 text-accent-contrast';

/** Runs a POST and keeps its error for display. */
function useAction(): [(path: string, body?: unknown) => Promise<boolean>, string | null, boolean] {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (path: string, body: unknown = {}) => {
    setBusy(true);
    setError(null);
    try {
      await postJson(path, body);
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return [run, error, busy];
}

function ErrorText({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" class="text-warning">
      {error}
    </p>
  ) : null;
}

/** The session's state, or "Start session"; in the panel, without the buttons that open it. */
export function SessionStatus({ inPanel = false }: { inPanel?: boolean }) {
  const session = useSession();
  const { setOpen } = useContext(PanelContext);
  const [run, error, busy] = useAction();
  const choice = useAgentChoice();
  if (!session) return null;
  const start = async () => {
    if (await run('/api/session/start', agentBody(choice))) setOpen(true);
  };
  // With the agents loaded, starting needs a chosen, installed agent.
  const canStart = !choice.agents || choice.chosen !== null;
  const noAgent = choice.agents?.every((agent) => !agent.installed) ?? false;
  const open = (
    <button type="button" class={button} onClick={() => setOpen(true)}>
      Open conversation
    </button>
  );
  const labels: Partial<Record<SessionSnapshot['state'], string>> = {
    starting: 'Starting the agent…',
    ready: 'Session ready.',
    busy: 'The agent is working.',
  };
  if (session.state === 'waiting') {
    return (
      <span class="flex flex-wrap items-center gap-2">
        <span class="text-warning">The agent is waiting for you.</span>
        {!inPanel && (
          <button type="button" class={primary} onClick={() => setOpen(true)}>
            Answer
          </button>
        )}
      </span>
    );
  }
  return (
    <span class="flex flex-wrap items-center gap-2">
      {labels[session.state] && <span>{labels[session.state]}</span>}
      {session.state === 'ended' && session.reason && (
        <span class="text-warning">Session ended: {session.reason}</span>
      )}
      {!isRunning(session) && <AgentPicker />}
      {!isRunning(session) && !noAgent && (
        <button
          type="button"
          class={primary}
          disabled={busy || !canStart}
          onClick={() => void start()}
        >
          Start session
        </button>
      )}
      {session.entries.length > 0 && !inPanel && open}
      <ErrorText error={error} />
    </span>
  );
}

/** How many of the agent's questions and permission requests are still open. */
function openPrompts(session: SessionSnapshot): number {
  return session.entries.filter((entry) => entry.kind === 'prompt' && entry.status === 'open')
    .length;
}

const BUTTON_LABELS: Record<SessionSnapshot['state'], string> = {
  none: 'No session',
  starting: 'Starting',
  ready: 'Session ready',
  busy: 'Working',
  waiting: 'Waiting for you',
  stopped: 'Session stopped',
  ended: 'Session ended',
};

/** The header's session button: the session's state and what waits; it opens the conversation. */
export function SessionButton() {
  const session = useSession();
  const { open, setOpen } = useContext(PanelContext);
  if (!session) return null;
  const waiting = openPrompts(session);
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      class={`flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm ${open ? 'bg-surface-muted' : ''}`}
    >
      <span aria-hidden="true" class={`h-2 w-2 rounded-full ${SESSION_DOTS[session.state]}`} />
      <span class={session.state === 'waiting' ? 'font-semibold text-warning' : ''}>
        {BUTTON_LABELS[session.state]}
      </span>
      {waiting > 0 && session.state !== 'waiting' && (
        <span class="font-semibold text-warning">· {waiting} waiting for you</span>
      )}
      <span class="sr-only">{open ? ', close the conversation' : ', open the conversation'}</span>
    </button>
  );
}

export const USAGE_KEY = 'stargaze.usage';

/** Whether token use is shown: off until the user turns it on, remembered by the browser. */
function useUsageShown(): [boolean, () => void] {
  const [shown, setShown] = useState(() => readStored(USAGE_KEY) === 'on');
  const toggle = () => {
    store(USAGE_KEY, shown ? 'off' : 'on');
    setShown(!shown);
  };
  return [shown, toggle];
}

/** The conversation panel, docked on the right; rendered once by the shell, shown while open. */
export function SessionPanel() {
  const session = useSession();
  const { open, setOpen } = useContext(PanelContext);
  const [run, error] = useAction();
  const [usageShown, toggleUsage] = useUsageShown();
  const end = useRef<HTMLDivElement>(null);
  const count = session?.entries.length ?? 0;
  useEffect(() => end.current?.scrollIntoView?.({ block: 'end' }), [count, open]);
  if (!open || !session) return null;
  const working = session.state === 'busy' || session.state === 'waiting';

  return (
    <aside
      aria-labelledby="conversation-heading"
      class="fixed inset-0 z-30 flex flex-col bg-surface md:sticky md:top-14 md:z-10 md:h-[calc(100vh-3.5rem)] md:w-[420px] md:shrink-0 md:border-l md:border-border-subtle"
    >
      <header class="flex flex-wrap items-center gap-2 border-b border-border-subtle px-4 py-3 text-sm">
        <h2 id="conversation-heading" class="text-base font-semibold">
          Conversation
        </h2>
        <span class="ml-auto flex items-center gap-2">
          {working && (
            <button type="button" class={button} onClick={() => void run('/api/session/interrupt')}>
              Stop
            </button>
          )}
          {isRunning(session) && (
            <button type="button" class={button} onClick={() => void run('/api/session/stop')}>
              Stop session
            </button>
          )}
          <button
            type="button"
            aria-label="Close the conversation"
            class="rounded-md p-1"
            onClick={() => setOpen(false)}
          >
            <Icon name="x" size={18} />
          </button>
        </span>
        <div class="flex w-full items-center gap-2 text-text-muted">
          <Switch label="Usage" on={usageShown} toggle={toggleUsage} />
          <span aria-hidden="true">Usage</span>
          {usageShown && session.entries.some((entry) => entry.kind === 'turn') && (
            <span class="ml-auto">Session: {usageText(session.usage)}</span>
          )}
        </div>
      </header>
      <div class="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3" aria-label="Messages">
        {session.entries.map((entry) => (
          <EntryView key={entry.seq} entry={entry} usageShown={usageShown} />
        ))}
        {session.waiting > 0 && (
          <p class="text-sm text-text-muted">
            {session.waiting === 1 ? '1 message waits' : `${session.waiting} messages wait`} for the
            current turn to end.
          </p>
        )}
        <div ref={end} />
      </div>
      <ErrorText error={error} />
      {isRunning(session) ? (
        <MessageBox />
      ) : (
        <div class="border-t border-border-subtle px-4 py-3">
          <AgentStatusLine inPanel />
        </div>
      )}
    </aside>
  );
}

function EntryView({ entry, usageShown }: { entry: SessionEntry; usageShown: boolean }) {
  switch (entry.kind) {
    case 'user':
      return (
        <div class="self-end rounded-md border border-border-subtle bg-surface-muted px-3 py-2">
          <p class="whitespace-pre-wrap">{entry.text}</p>
        </div>
      );
    case 'assistant':
      return <Markdown source={entry.text} />;
    case 'tool':
      if (entry.replaced) return null;
      return (
        <p class={`text-sm ${entry.error ? 'text-error' : 'text-text-muted'}`}>{entry.text}</p>
      );
    case 'prompt':
      return <PromptCard prompt={entry} />;
    case 'turn':
      return (
        <>
          {entry.outcome === 'stopped' && <p class="text-sm text-text-muted">Stopped by you.</p>}
          {entry.outcome === 'error' && <p class="text-sm text-error">{entry.error}</p>}
          {usageShown && <p class="text-sm text-text-muted">Tokens: {usageText(entry.usage)}</p>}
        </>
      );
    case 'notice':
      return <p class="text-sm text-text-muted">{entry.text}</p>;
  }
}

const PROMPT_STATUS: Record<Exclude<Prompt['status'], 'open'>, string> = {
  allowed: 'Allowed',
  denied: 'Denied',
  answered: 'Answered',
  cancelled: 'Cancelled',
};

/** A permission or question prompt, with its buttons while it is open. */
export function PromptCard({ prompt }: { prompt: Prompt }) {
  const [run, error, busy] = useAction();
  const answer = (value: PromptAnswer) =>
    void run(`/api/session/prompts/${encodeURIComponent(prompt.id)}`, { answer: value });
  const open = prompt.status === 'open';
  return (
    <section
      aria-label={prompt.questions ? 'Question from the agent' : 'Permission request'}
      class={`flex flex-col gap-2 rounded-md border px-3 py-2 ${open ? 'border-accent' : 'border-border-subtle'}`}
    >
      {prompt.questions ? (
        <Questions questions={prompt.questions} open={open && !busy} onAnswer={answer} />
      ) : (
        <>
          <p>
            The agent wants to use <strong>{prompt.summary}</strong>.
          </p>
          <details class="text-sm">
            <summary class="cursor-pointer text-text-muted">Details</summary>
            <pre class="overflow-x-auto whitespace-pre-wrap font-mono text-xs">
              {JSON.stringify(prompt.input, null, 2)}
            </pre>
          </details>
          {open && (
            <span class="flex flex-wrap gap-2">
              <button
                type="button"
                class={primary}
                disabled={busy}
                onClick={() => answer({ kind: 'allow' })}
              >
                Allow
              </button>
              {prompt.suggestions.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  class={button}
                  disabled={busy}
                  onClick={() => answer({ kind: 'allow', suggestion: index })}
                >
                  Allow, and {label}
                </button>
              ))}
              <button
                type="button"
                class={button}
                disabled={busy}
                onClick={() => answer({ kind: 'deny' })}
              >
                Deny
              </button>
            </span>
          )}
        </>
      )}
      {!open && (
        <p class="text-sm text-text-muted">
          {PROMPT_STATUS[prompt.status as Exclude<Prompt['status'], 'open'>]}
          {prompt.applied ? `, and ${prompt.applied}` : ''}
        </p>
      )}
      <ErrorText error={error} />
    </section>
  );
}

/** Each question with its options and a field for an answer of the user's own. */
function Questions({
  questions,
  open,
  onAnswer,
}: {
  questions: Question[];
  open: boolean;
  onAnswer: (answer: PromptAnswer) => void;
}) {
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const toggle = (question: Question, label: string) =>
    setChosen((current) => {
      const picked = current[question.question] ?? [];
      const next = question.multiSelect
        ? picked.includes(label)
          ? picked.filter((item) => item !== label)
          : [...picked, label]
        : [label];
      return { ...current, [question.question]: next };
    });
  const answers = Object.fromEntries(
    questions.map((question) => [
      question.question,
      own[question.question]?.trim() || (chosen[question.question] ?? []).join(', '),
    ]),
  );
  const complete = Object.values(answers).every(Boolean);
  return (
    <>
      {questions.map((question) => (
        <fieldset key={question.question} class="flex flex-col gap-1" disabled={!open}>
          <legend class="font-semibold">{question.question}</legend>
          {question.options.map((option) => (
            <label key={option.label} class="flex items-baseline gap-2">
              <input
                type={question.multiSelect ? 'checkbox' : 'radio'}
                name={question.question}
                checked={(chosen[question.question] ?? []).includes(option.label)}
                onChange={() => toggle(question, option.label)}
              />
              <span>
                {option.label}
                {option.description && <span class="text-text-muted"> — {option.description}</span>}
              </span>
            </label>
          ))}
          <input
            type="text"
            aria-label={`Your own answer to: ${question.question}`}
            placeholder="Or type your own answer"
            class="rounded-md border border-border bg-surface px-2 py-1"
            value={own[question.question] ?? ''}
            onInput={(event) =>
              setOwn({ ...own, [question.question]: (event.target as HTMLInputElement).value })
            }
          />
        </fieldset>
      ))}
      {open && (
        <button
          type="button"
          class={`${primary} self-start`}
          disabled={!complete}
          onClick={() => onAnswer({ kind: 'answers', answers })}
        >
          Send answer
        </button>
      )}
    </>
  );
}

/** The message box: Enter sends, Shift+Enter adds a line; empty text is not sent. */
function MessageBox() {
  const [text, setText] = useState('');
  const [run, error, busy] = useAction();
  const send = async () => {
    if (!text.trim()) return;
    if (await run('/api/session/message', { text })) setText('');
  };
  return (
    <form
      class="flex flex-col gap-2 border-t border-border px-4 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <textarea
        aria-label="Message to the agent"
        rows={3}
        class="rounded-md border border-border bg-surface px-2 py-1"
        placeholder="Message Agent"
        title="Enter sends, Shift+Enter adds a line"
        value={text}
        onInput={(event) => setText((event.target as HTMLTextAreaElement).value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            void send();
          }
        }}
      />
      <ErrorText error={error} />
      <button type="submit" class={`${primary} self-end`} disabled={busy || !text.trim()}>
        Send
      </button>
    </form>
  );
}
