import { useState } from 'preact/hooks';

/*
 * The short tutorial (add-project-onboarding D7): five steps of the OpenSpec cycle and the
 * practice behind each. Remembered in the browser only; it writes nothing to the project.
 */

export const TUTORIAL_KEY = 'stargaze.tutorial';

/** Step texts; a path between backticks is shown in the monospace font. */
export const TUTORIAL_STEPS: { title: string; text: string }[] = [
  {
    title: 'Steering',
    text:
      'Start with the steering: the context in `openspec/config.yaml` holds the constraints every ' +
      'change is planned against, such as stack, architecture and rules. Keep it short, since it ' +
      'is sent with every artifact.',
  },
  {
    title: 'Propose',
    text:
      'Describe each change as a problem and a scope with "New change". One focused change at a ' +
      'time keeps plans easy to review and archives free of conflicts.',
  },
  {
    title: 'Review',
    text:
      'Read the proposal, specs, design and tasks before any code is written. Approve them, or ' +
      'request changes with comments on the lines that need them.',
  },
  {
    title: 'Apply',
    text:
      'Implement from the change page, all tasks or one section at a time. Follow the current ' +
      'task here and answer the agent’s permission prompts in the session.',
  },
  {
    title: 'Archive',
    text:
      'When every task is done, verify, then archive. The change’s specs become the project’s ' +
      'specs: the source of truth the next change is planned against.',
  },
];

export const tutorialDismissed = () => {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === 'dismissed';
  } catch {
    return false;
  }
};

export function Tutorial({
  onClose,
  onSetUp,
}: {
  onClose: () => void;
  /** Given in an empty project: the Steering step offers the guided setup. */
  onSetUp?: () => void;
}) {
  const [step, setStep] = useState(0);
  const current = TUTORIAL_STEPS[step]!;
  const last = step === TUTORIAL_STEPS.length - 1;
  const button = 'rounded-md border border-border px-2 py-0.5';
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Guide"
      class="fixed inset-0 z-30 flex items-center justify-center bg-surface-muted/80 p-4"
    >
      <section class="flex w-full max-w-lg flex-col gap-3 rounded-md border border-border bg-surface p-5">
        <p class="text-sm text-text-muted">
          Step {step + 1} of {TUTORIAL_STEPS.length}
        </p>
        <h2 class="text-xl font-semibold">{current.title}</h2>
        <p>
          {current.text.split('`').map((part, index) =>
            index % 2 === 1 ? (
              <code key={index} class="font-mono">
                {part}
              </code>
            ) : (
              part
            ),
          )}
        </p>
        {step === 0 && onSetUp && (
          <button
            type="button"
            class="self-start rounded-md border border-accent px-2 py-0.5"
            onClick={onSetUp}
          >
            Set up step by step
          </button>
        )}
        <div class="flex flex-wrap items-center gap-2">
          {step > 0 && (
            <button type="button" class={button} onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          {!last && (
            <button
              type="button"
              class="rounded-md border border-accent bg-accent px-2 py-0.5 text-accent-contrast"
              onClick={() => setStep(step + 1)}
            >
              Next
            </button>
          )}
          <button type="button" class={`${button} ml-auto`} onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            class={button}
            onClick={() => {
              try {
                localStorage.setItem(TUTORIAL_KEY, 'dismissed');
              } catch {
                // Storage blocked: the tutorial closes for this page load only.
              }
              onClose();
            }}
          >
            Don't show again
          </button>
        </div>
      </section>
    </div>
  );
}
