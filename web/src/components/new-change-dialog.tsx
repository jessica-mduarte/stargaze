import { useEffect, useRef, useState } from 'preact/hooks';
import { postJson } from '../api/post';
import type { AgentRequest, ModelChoice } from '../api/types';
import { Icon } from '../theme/icons';
import { clearDraft, FieldInput, readDraft, writeDraft, type Answers } from './onboarding-fields';
import { RequestModel } from './request-model';
import { PROPOSE_FIELDS, proposeText } from './requests';

/*
 * The New change popup (redesign-new-change-form): the propose fields, required ones first.
 * A native modal `<dialog>`, so the browser keeps the focus inside, closes it on Escape,
 * blocks the page behind it and gives the focus back to the button that opened it.
 */

/** Where unsent text is kept in this browser tab. */
export const NEW_CHANGE_KEY = 'stargaze.newChange';

export function NewChangeDialog({
  open,
  onClose,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  onSent: (request: AgentRequest) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Kept here while closed too, for a browser that refuses storage.
  const [answers, setAnswers] = useState<Answers>(() => readDraft(NEW_CHANGE_KEY));
  const [model, setModel] = useState<ModelChoice | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setModel(undefined);
    dialog.current?.showModal();
    dialog.current?.querySelector('textarea')?.focus();
  }, [open]);

  if (!open) return null;

  // Closing the element, not only unmounting it, is what returns the focus.
  const close = () => dialog.current?.close();
  const set = (key: string, value: string) => {
    const next = { ...answers, [key]: value };
    setAnswers(next);
    writeDraft(next, NEW_CHANGE_KEY);
  };
  const send = async () => {
    const missing = PROPOSE_FIELDS.filter((field) => field.required && !answers[field.key]?.trim());
    if (missing.length > 0) {
      setError(
        `Describe the ${missing.map((field) => field.label.toLowerCase()).join(' and the ')}.`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const request = await postJson<AgentRequest>('/api/requests', {
        kind: 'propose',
        change: null,
        text: proposeText(answers),
        model,
      });
      setAnswers({});
      clearDraft(NEW_CHANGE_KEY);
      close();
      onSent(request);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fields = (required: boolean) =>
    PROPOSE_FIELDS.filter((field) => field.required === required).map((field) => (
      <FieldInput
        key={field.key}
        field={{ ...field, example: '', rows: required ? 4 : 3 }}
        idPrefix="new-change"
        value={answers[field.key] ?? ''}
        missing={false}
        hintInside={!required}
        onInput={(value) => set(field.key, value)}
      />
    ));

  return (
    <dialog
      ref={dialog}
      aria-labelledby="new-change-heading"
      onClose={onClose}
      class="m-auto w-[calc(100%-2rem)] max-w-2xl rounded-md border border-border bg-surface p-5 text-text backdrop:bg-surface-muted/80"
    >
      <form
        aria-label="New change"
        class="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <header>
          <div class="flex items-center justify-between">
            <h2 id="new-change-heading" class="text-xl font-semibold">
              New change
            </h2>
            <button type="button" aria-label="Close" class="rounded-md p-1" onClick={close}>
              <Icon name="x" size={18} />
            </button>
          </div>
          <p class="text-text-muted">
            Describe one focused change. The agent writes the plan for you to review.
          </p>
        </header>
        {fields(true)}
        <div class="grid gap-4 sm:grid-cols-2">{fields(false)}</div>
        {error && (
          <p role="alert" class="text-warning">
            {error}
          </p>
        )}
        <div class="flex flex-wrap items-center justify-end gap-2 text-sm">
          <span class="flex-1 basis-60 text-text-muted">
            If the agent is busy, this waits until it is free.
          </span>
          <RequestModel kind="propose" value={model} onChange={setModel} />
          <button type="button" class="rounded-md border border-border px-3 py-1" onClick={close}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            class="rounded-md border border-accent bg-accent px-3 py-1 text-accent-contrast"
          >
            Send to agent
          </button>
        </div>
      </form>
    </dialog>
  );
}
