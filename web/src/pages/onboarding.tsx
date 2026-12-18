import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import { postJson } from '../api/post';
import type { AgentRequest } from '../api/types';
import {
  clearDraft,
  FieldInput,
  hasFirstChange,
  missingFields,
  ONBOARDING_FIELDS,
  readDraft,
  steeringText,
  writeDraft,
  type Answers,
} from '../components/onboarding-fields';

/*
 * The onboarding questionnaire (add-project-onboarding D6): product and features are
 * required, everything else is optional. The answers go to the agent as one request; the
 * agent writes the steering and the first proposal. Nothing is written to the project here.
 */

export { DRAFT_KEY, ONBOARDING_FIELDS, onboardingText } from '../components/onboarding-fields';

export function OnboardingPage() {
  const [answers, setAnswers] = useState<Answers>(readDraft);
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<AgentRequest | null>(null);

  useEffect(() => {
    if (!sent) writeDraft(answers);
  }, [answers, sent]);

  const send = async () => {
    const empty = missingFields(answers, ONBOARDING_FIELDS);
    setMissing(empty);
    if (empty.length > 0) return;
    setSending(true);
    setError(null);
    try {
      const request = await postJson<AgentRequest>('/api/requests', {
        kind: 'onboard',
        // The page sends only its own fields (D5).
        text: steeringText(answers),
      });
      clearDraft();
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
      {hasFirstChange(answers) && (
        <p role="note" class="text-sm text-text-muted">
          The first change you described in the guided setup is not sent from this page.
        </p>
      )}
      {ONBOARDING_FIELDS.map((field) => (
        <FieldInput
          key={field.key}
          field={field}
          idPrefix="onboarding"
          value={answers[field.key] ?? ''}
          missing={missing.includes(field.key)}
          onInput={(value) => setAnswers({ ...answers, [field.key]: value })}
        />
      ))}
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
