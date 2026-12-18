import { createContext } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { postJson } from '../api/post';
import type { AgentRequest } from '../api/types';
import {
  clearDraft,
  FieldInput,
  FIRST_CHANGE_FIELDS,
  hasFirstChange,
  missingFields,
  ONBOARDING_FIELDS,
  onboardingText,
  readDraft,
  writeDraft,
  type Answers,
  type OnboardingField,
} from './onboarding-fields';

/*
 * The guided setup (add-guided-setup): the onboarding in four grouped steps, with an example
 * for every field and an editable summary. Optional; offered only in an empty project.
 */

const [product, features, ...technical] = ONBOARDING_FIELDS;

export const SETUP_STEPS: { title: string; intro: string; fields: OnboardingField[] }[] = [
  {
    title: 'Product and features',
    intro: 'What you are building and everything it must do. Both are required.',
    fields: [product!, features!],
  },
  {
    title: 'Technical choices',
    intro:
      'All optional. What you fill in becomes a constraint in the steering; leave stack or architecture empty and the agent suggests them for you to approve.',
    fields: technical,
  },
  {
    title: 'The first change',
    intro:
      'Optional. Describe what to build first, or leave it empty and the agent plans the first change from the features.',
    fields: FIRST_CHANGE_FIELDS,
  },
];

const SUMMARY = SETUP_STEPS.length;
const STEP_COUNT = SETUP_STEPS.length + 1;

/** Opens the guided setup from anywhere in the app; `available` only in an empty project. */
export const GuidedSetupContext = createContext<{ available: boolean; open: () => void }>({
  available: false,
  open: () => {},
});
export const useGuidedSetup = () => useContext(GuidedSetupContext);

export function GuidedSetup({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>(readDraft);
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<AgentRequest | null>(null);
  // Optional fields opened from "Not given" in the summary.
  const [adding, setAdding] = useState<string[]>([]);

  useEffect(() => {
    if (!sent) writeDraft(answers);
  }, [answers, sent]);

  // In the summary: answered fields, required ones, and those the user opened. The first
  // change's required fields count only once it is described.
  const shown = (fields: OnboardingField[], field: OnboardingField) =>
    Boolean(answers[field.key]?.trim()) ||
    adding.includes(field.key) ||
    (field.required && (fields !== FIRST_CHANGE_FIELDS || hasFirstChange(answers)));
  const set = (key: string, value: string) => setAnswers({ ...answers, [key]: value });
  const check = (fields: OnboardingField[]) => {
    const empty = missingFields(answers, fields);
    setMissing(empty);
    return empty.length === 0;
  };
  const next = () => {
    if (check(SETUP_STEPS[step]!.fields)) setStep(step + 1);
  };
  const send = async () => {
    const steps = SETUP_STEPS.map((item) => item.fields);
    if (!steps.every((fields) => missingFields(answers, fields).length === 0)) {
      check(steps.flat());
      return;
    }
    setSending(true);
    setError(null);
    try {
      setSent(
        await postJson<AgentRequest>('/api/requests', {
          kind: 'onboard',
          text: onboardingText(answers),
        }),
      );
      clearDraft();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSending(false);
    }
  };

  const input = (field: OnboardingField) => (
    <FieldInput
      key={field.key}
      field={field}
      idPrefix="setup"
      value={answers[field.key] ?? ''}
      missing={missing.includes(field.key)}
      onInput={(value) => set(field.key, value)}
    />
  );
  const button = 'rounded-md border border-border px-2 py-0.5';
  const primary = 'rounded-md border border-accent bg-accent px-2 py-0.5 text-accent-contrast';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Set up step by step"
      class="fixed inset-0 z-30 flex items-center justify-center bg-surface-muted/80 p-4"
    >
      <section class="flex max-h-full w-full max-w-2xl flex-col gap-3 overflow-y-auto rounded-md border border-border bg-surface p-5">
        {sent ? (
          <>
            <h2 class="text-xl font-semibold">Sent to the agent</h2>
            <p role="status">
              Request #{sent.id}. The agent writes the steering in{' '}
              <code class="font-mono">openspec/config.yaml</code>, then proposes the first change
              for you to review.
            </p>
            <button type="button" class={`${button} self-start`} onClick={onClose}>
              Close
            </button>
          </>
        ) : (
          <>
            <p class="text-sm text-text-muted">
              Step {step + 1} of {STEP_COUNT}
            </p>
            {step < SUMMARY ? (
              <>
                <h2 class="text-xl font-semibold">{SETUP_STEPS[step]!.title}</h2>
                <p class="text-text-muted">{SETUP_STEPS[step]!.intro}</p>
                {SETUP_STEPS[step]!.fields.map(input)}
              </>
            ) : (
              <>
                <h2 class="text-xl font-semibold">Summary</h2>
                <p class="text-text-muted">
                  Check your answers and change anything here. Then send them to the agent as one
                  request.
                </p>
                {SETUP_STEPS.map((item) => (
                  <section key={item.title} aria-label={item.title} class="flex flex-col gap-2">
                    <h3 class="font-semibold">{item.title}</h3>
                    {item.fields.map((field) =>
                      shown(item.fields, field) ? (
                        input(field)
                      ) : (
                        <p key={field.key} class="text-sm">
                          <span class="font-semibold">{field.label}:</span>{' '}
                          <button
                            type="button"
                            class="text-text-muted underline"
                            aria-label={`${field.label}: not given. Add it`}
                            onClick={() => setAdding([...adding, field.key])}
                          >
                            Not given
                          </button>
                        </p>
                      ),
                    )}
                  </section>
                ))}
              </>
            )}
            {error && (
              <p role="alert" class="text-warning">
                {error}
              </p>
            )}
            <div class="flex flex-wrap items-center gap-2">
              {step > 0 && (
                <button type="button" class={button} onClick={() => setStep(step - 1)}>
                  Back
                </button>
              )}
              {step < SUMMARY ? (
                <button type="button" class={primary} onClick={next}>
                  Next
                </button>
              ) : (
                <button
                  type="button"
                  class={primary}
                  disabled={sending}
                  onClick={() => void send()}
                >
                  Send to the agent
                </button>
              )}
              <button type="button" class={`${button} ml-auto`} onClick={onClose}>
                Close
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
