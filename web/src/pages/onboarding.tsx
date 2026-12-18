import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { postJson } from '../api/post';
import type { AgentRequest } from '../api/types';

/*
 * The onboarding questionnaire (add-project-onboarding D6): product and features are
 * required, everything else is optional. The answers go to the agent as one request; the
 * agent writes the steering and the first proposal. Nothing is written to the project here.
 */

export interface OnboardingField {
  key: string;
  label: string;
  hint: string;
  required: boolean;
  /** Rows of the text box. */
  rows: number;
}

export const ONBOARDING_FIELDS: OnboardingField[] = [
  {
    key: 'product',
    label: 'Product',
    hint: 'What it is and who uses it, in a few sentences.',
    required: true,
    rows: 3,
  },
  {
    key: 'features',
    label: 'Features',
    hint: 'Everything the application must do, one feature per line, with its main rules.',
    required: true,
    rows: 8,
  },
  {
    key: 'stack',
    label: 'Stack',
    hint: 'Languages, frameworks, database, hosting. Leave empty and the agent suggests one.',
    required: false,
    rows: 2,
  },
  {
    key: 'architecture',
    label: 'Architecture',
    hint: 'Style and boundaries, for example hexagonal or a modular monolith. Leave empty and the agent suggests one.',
    required: false,
    rows: 2,
  },
  {
    key: 'patterns',
    label: 'Patterns',
    hint: 'Patterns and conventions every change must follow.',
    required: false,
    rows: 2,
  },
  {
    key: 'constraints',
    label: 'Constraints',
    hint: 'What must never happen: compliance, performance, compatibility.',
    required: false,
    rows: 2,
  },
  {
    key: 'testing',
    label: 'Testing',
    hint: 'How changes are tested and what counts as done.',
    required: false,
    rows: 2,
  },
  {
    key: 'language',
    label: 'Artifact language',
    hint: 'The language of proposals, specs, designs and tasks, for example Brazilian Portuguese.',
    required: false,
    rows: 1,
  },
];

/** Where an unsent draft is kept, so a reload loses nothing. */
export const DRAFT_KEY = 'stargaze.onboarding';

type Answers = Record<string, string>;

function readDraft(): Answers {
  try {
    const value = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}') as unknown;
    return value && typeof value === 'object' ? (value as Answers) : {};
  } catch {
    return {};
  }
}

/** The request text: one `## <field>` heading per filled field, in the form's order. */
export function onboardingText(answers: Answers): string {
  return ONBOARDING_FIELDS.filter((field) => answers[field.key]?.trim())
    .map((field) => `## ${field.label}\n${answers[field.key]!.trim()}`)
    .join('\n\n');
}

export function OnboardingPage() {
  const [answers, setAnswers] = useState<Answers>(readDraft);
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<AgentRequest | null>(null);

  useEffect(() => {
    if (!sent) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(answers));
  }, [answers, sent]);

  const send = async () => {
    const empty = ONBOARDING_FIELDS.filter(
      (field) => field.required && !answers[field.key]?.trim(),
    );
    setMissing(empty.map((field) => field.key));
    if (empty.length > 0) return;
    setSending(true);
    setError(null);
    try {
      const request = await postJson<AgentRequest>('/api/requests', {
        kind: 'onboard',
        text: onboardingText(answers),
      });
      sessionStorage.removeItem(DRAFT_KEY);
      setSent(request);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div class="flex flex-col gap-3">
        <h1 class="text-2xl font-semibold">Describe the project</h1>
        <p role="status">
          Sent to the agent as request #{sent.id}. It writes the steering in{' '}
          <code class="font-mono">openspec/config.yaml</code>, then proposes the first change for
          you to review.
        </p>
        <Link href="/" class="self-start text-accent">
          Back to the changes
        </Link>
      </div>
    );
  }

  return (
    <form
      class="flex max-w-3xl flex-col gap-4"
      aria-label="Describe the project"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <h1 class="text-2xl font-semibold">Describe the project</h1>
      <p class="text-text-muted">
        The agent turns this into the project's steering (the context every OpenSpec artifact is
        planned against) and its first change. Product and features are required; the rest is
        optional, and the agent suggests a stack and an architecture when you leave them empty.
      </p>
      {ONBOARDING_FIELDS.map((field) => {
        const id = `onboarding-${field.key}`;
        const isMissing = missing.includes(field.key);
        return (
          <div key={field.key} class="flex flex-col gap-1">
            <label for={id} class="font-semibold">
              {field.label}
              {field.required ? '' : ' (optional)'}
            </label>
            <p id={`${id}-hint`} class="text-sm text-text-muted">
              {field.hint}
            </p>
            <textarea
              id={id}
              rows={field.rows}
              aria-describedby={`${id}-hint`}
              aria-invalid={isMissing || undefined}
              class="rounded-md border border-border bg-surface p-2"
              value={answers[field.key] ?? ''}
              onInput={(event) =>
                setAnswers({ ...answers, [field.key]: event.currentTarget.value })
              }
            />
            {isMissing && (
              <p role="alert" class="text-sm text-warning">
                Describe the {field.label.toLowerCase()}.
              </p>
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" class="text-warning">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={sending}
        class="self-start rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
      >
        Send to the agent
      </button>
    </form>
  );
}
