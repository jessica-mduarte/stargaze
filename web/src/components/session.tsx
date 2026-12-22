import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { LaneContext, useApi, useLane, useLanes, useSession, useSessionPath } from '../api/hooks';
import { postJson } from '../api/post';
import type {
  AgentRequest,
  PromptAnswer,
  Question,
  SessionEntry,
  SessionSnapshot,
} from '../api/types';
import { usageText } from '../log/usage';
import { Markdown } from '../markdown/markdown';
import { readStored, store } from '../stored';
import { Icon } from '../theme/icons';
import { SESSION_DOTS } from '../theme/states';
import { choiceBody, ModelPicker, useLaneChoice } from './agent-choice';
import { laneName } from './lane-name';
import { questionText } from './handoff';
import { currentRequest, LanesSidebar } from './lanes';
import { AgentStatusLine, RequestForm } from './requests';
import { useResize } from './resize';
import { Switch } from './switch';

/*
 * The dashboard sessions (design D7): a window with one lane's conversation, the message box
 * and the prompts the agent is waiting on, beside the list of lanes, plus the session button
 * in the header. The window opens from every page and floats at the bottom right; on a phone
 * it fills the screen (add-agent-lanes D9).
 */

type Prompt = Extract<SessionEntry, { kind: 'prompt' }>;

const RUNNING: readonly SessionSnapshot['state'][] = ['starting', 'ready', 'busy', 'waiting'];
export const isRunning = (session: SessionSnapshot | undefined) =>
  !!session && RUNNING.includes(session.state);

/** Whether the panel is open and on which lane, shared by all that opens it. */
export const PanelContext = createContext<{
  open: boolean;
  setOpen: (open: boolean) => void;
  lane: string | null;
  /** Opens the panel on a lane. */
  openLane: (lane: string) => void;
}>({ open: false, setOpen: () => {}, lane: null, openLane: () => {} });

export function SessionPanelProvider({ children }: { children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  const [lane, setLane] = useState<string | null>(null);
  const openLane = (id: string) => {
    setLane(id);
    setOpen(true);
  };
  return (
    <PanelContext.Provider value={{ open, setOpen, lane, openLane }}>
      {children}
    </PanelContext.Provider>
  );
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
  const lane = useLane();
  const several = (useLanes()?.length ?? 0) > 1;
  const path = useSessionPath();
  const { setOpen } = useContext(PanelContext);
  const [run, error, busy] = useAction();
  const choice = useLaneChoice();
  if (!lane) return null;
  const { session } = lane;
  const start = async () => {
    // The lane's saved agent is gone and only one is installed: that one takes its place.
    const replaced = lane.agent && choice.chosen && choice.chosen !== lane.agent;
    if (replaced && !(await run(`/api/lanes/${lane.id}`, choiceBody(choice.chosen)))) return;
    const body = choice.agents && choice.chosen ? choiceBody(choice.chosen, choice.model) : {};
    if (await run(path('start'), body)) setOpen(true);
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
      {!isRunning(session) && <ModelPicker choice={choice} upwards />}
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
      {inPanel && several && !isRunning(session) && (
        <button
          type="button"
          class={button}
          disabled={busy}
          onClick={() => void run(`/api/lanes/${lane.id}/remove`)}
        >
          Remove lane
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

/** What needs the user first, then what runs. */
const URGENCY: readonly SessionSnapshot['state'][] = [
  'waiting',
  'busy',
  'starting',
  'ready',
  'ended',
  'stopped',
  'none',
];

/**
 * The header's session button: the most urgent lane's state and what waits there; it opens
 * that lane's conversation.
 */
export function SessionButton() {
  const lanes = useLanes();
  const { open, setOpen, openLane } = useContext(PanelContext);
  const lane = URGENCY.map((state) => lanes?.find((item) => item.session.state === state)).find(
    Boolean,
  );
  if (!lane) return null;
  const { session } = lane;
  const waiting = openPrompts(session);
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => (open ? setOpen(false) : openLane(lane.id))}
      class={`flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm ${open ? 'bg-surface-muted' : ''}`}
    >
      <span aria-hidden="true" class={`h-2 w-2 rounded-full ${SESSION_DOTS[session.state]}`} />
      <span class={session.state === 'waiting' ? 'font-semibold text-warning' : ''}>
        {BUTTON_LABELS[session.state]}
      </span>
      {waiting > 0 && session.state !== 'waiting' && (
        <span class="font-semibold text-warning">· {waiting} waiting for you</span>
      )}
      <span class="sr-only">
        {lanes!.length > 1 && ` in ${laneName(lane.id)}`}
        {open ? ', close the conversation' : ', open the conversation'}
      </span>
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

/** The conversation window; rendered once by the shell, shown while open. */
export function SessionPanel() {
  const { lane } = useContext(PanelContext);
  return (
    <LaneContext.Provider value={lane}>
      <Conversation />
    </LaneContext.Provider>
  );
}

function Conversation() {
  const lane = useLane();
  const several = (useLanes()?.length ?? 0) > 1;
  const session = useSession();
  const path = useSessionPath();
  const { open, setOpen } = useContext(PanelContext);
  const [run, error] = useAction();
  const [usageShown, toggleUsage] = useUsageShown();
  const end = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const { style, handles } = useResize(frame, conversation);
  const count = session?.entries.length ?? 0;
  useEffect(() => end.current?.scrollIntoView?.({ block: 'end' }), [count, open, lane?.id]);
  if (!open || !lane || !session) return null;
  const working = session.state === 'busy' || session.state === 'waiting';

  return (
    <aside
      ref={frame}
      style={style}
      aria-labelledby="conversation-heading"
      class="fixed inset-0 z-30 flex overflow-hidden bg-surface md:inset-auto md:right-4 md:bottom-4 md:h-[min(var(--chat-h,36rem),calc(100vh-5.5rem))] md:max-w-[calc(100vw-2rem)] md:rounded-md md:border md:border-border md:shadow-md"
    >
      {handles}
      <LanesSidebar current={lane.id} />
      {/* The key keeps what is typed or chosen in one lane out of another. */}
      <div
        key={lane.id}
        ref={conversation}
        class="flex min-w-0 flex-1 flex-col text-sm md:w-[var(--chat-w,340px)] md:flex-initial"
      >
        <header class="flex flex-wrap items-center gap-2 border-b border-border-subtle px-3 py-2">
          <h2 id="conversation-heading" class="text-base font-semibold">
            {several ? laneName(lane.id) : 'Conversation'}
          </h2>
          <span class="ml-auto flex items-center gap-2">
            {working && (
              <button type="button" class={button} onClick={() => void run(path('interrupt'))}>
                Stop
              </button>
            )}
            {isRunning(session) && (
              <button type="button" class={button} onClick={() => void run(path('stop'))}>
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
        <div class="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-3" aria-label="Messages">
          {session.entries.map((entry) => (
            <EntryView key={entry.seq} entry={entry} usageShown={usageShown} />
          ))}
          {session.waiting > 0 && (
            <p class="text-sm text-text-muted">
              {session.waiting === 1 ? '1 message waits' : `${session.waiting} messages wait`} for
              the current turn to end.
            </p>
          )}
          <div ref={end} />
        </div>
        <ErrorText error={error} />
        {isRunning(session) ? (
          <MessageBox />
        ) : (
          <div class="border-t border-border px-3 py-3">
            <AgentStatusLine inPanel />
          </div>
        )}
      </div>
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
  const path = useSessionPath();
  const [run, error, busy] = useAction();
  const answer = (value: PromptAnswer) =>
    void run(path(`prompts/${encodeURIComponent(prompt.id)}`), { answer: value });
  const open = prompt.status === 'open';
  return (
    <section
      aria-label={prompt.questions ? 'Question from the agent' : 'Permission request'}
      class={`flex flex-col gap-2 rounded-md border px-3 py-2 ${open ? 'border-accent' : 'border-border-subtle'}`}
    >
      {prompt.questions ? (
        <>
          <Questions questions={prompt.questions} open={open && !busy} onAnswer={answer} />
          {open && <DiscussQuestion questions={prompt.questions} />}
        </>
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

/**
 * "Discuss" beside the answers of a question asked during an implement request: sending the form
 * stops that turn, so the request pauses (add-design-handoff D4).
 */
function DiscussQuestion({ questions }: { questions: Question[] }) {
  const lane = useLane();
  const id = lane && currentRequest(lane.session);
  const requests = useApi<{ requests: AgentRequest[] }>('/api/requests').data?.requests;
  const request = requests?.find((item) => item.id === id && item.kind === 'implement');
  const [open, setOpen] = useState(false);
  if (!request) return null;
  if (!open) {
    return (
      <button type="button" class={`${button} self-start`} onClick={() => setOpen(true)}>
        Discuss
      </button>
    );
  }
  return (
    <div class="border-t border-border-subtle pt-2">
      <p class="pb-2 text-text-muted">Sending stops this turn: request #{request.id} pauses.</p>
      <RequestForm
        kind="explore"
        change={request.change}
        initialText={questionText(questions)}
        modelType="planning"
        extra={{ discusses: request.id }}
        onClose={() => setOpen(false)}
      />
    </div>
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
  const path = useSessionPath();
  const [run, error, busy] = useAction();
  const send = async () => {
    if (!text.trim()) return;
    if (await run(path('message'), { text })) setText('');
  };
  return (
    <form
      class="flex flex-col gap-2 border-t border-border px-3 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <textarea
        aria-label="Message to the agent"
        rows={2}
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
