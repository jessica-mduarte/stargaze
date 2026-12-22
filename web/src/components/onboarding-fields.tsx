import { PROPOSE_FIELDS } from './requests';

/*
 * The onboarding fields, shared by the onboarding page and the guided setup dialog
 * (add-guided-setup D2, D5): one list of fields, one draft, one request text.
 */

export interface OnboardingField {
  key: string;
  label: string;
  hint: string;
  required: boolean;
  /** A filled answer from the fictional project of the examples (add-guided-setup D3), or ''. */
  example: string;
  /** Rows of the text box. */
  rows: number;
}

export const ONBOARDING_FIELDS: OnboardingField[] = [
  {
    key: 'product',
    label: 'Product',
    hint: 'What it is and who uses it, in a few sentences.',
    required: true,
    example:
      "Crumb lets customers of one neighborhood bakery order bread and pastries ahead and pick them up at a chosen time. The bakery staff use it to see and prepare the day's orders.",
    rows: 3,
  },
  {
    key: 'features',
    label: 'Features',
    hint: 'Everything the application must do, one feature per line, with its main rules.',
    required: true,
    example:
      "- Menu: products with price, photo and daily availability.\n- Order ahead: choose items and a pickup slot; slots close when full.\n- Payment at pickup only.\n- Staff view: today's orders by pickup time, marked ready or collected.",
    rows: 8,
  },
  {
    key: 'stack',
    label: 'Stack',
    hint: 'Languages, frameworks, database, hosting. Leave empty and the agent suggests one.',
    required: false,
    example: 'TypeScript, Node 22, PostgreSQL, deployed as one container.',
    rows: 2,
  },
  {
    key: 'architecture',
    label: 'Architecture',
    hint: 'Style and boundaries, for example hexagonal or a modular monolith. Leave empty and the agent suggests one.',
    required: false,
    example: 'Modular monolith: menu, orders and staff as modules with their own tables.',
    rows: 2,
  },
  {
    key: 'patterns',
    label: 'Patterns',
    hint: 'Patterns and conventions every change must follow.',
    required: false,
    example: 'Validation at the HTTP boundary; no logic in route handlers.',
    rows: 2,
  },
  {
    key: 'constraints',
    label: 'Constraints',
    hint: 'What must never happen: compliance, performance, compatibility.',
    required: false,
    example: 'Works on a phone over a slow connection; no customer accounts.',
    rows: 2,
  },
  {
    key: 'testing',
    label: 'Testing',
    hint: 'How changes are tested and what counts as done.',
    required: false,
    example: 'Unit tests for every module; one end-to-end test per feature.',
    rows: 2,
  },
  {
    key: 'language',
    label: 'Artifact language',
    hint: 'The language of proposals, specs, designs and tasks, for example Brazilian Portuguese.',
    required: false,
    example: 'English',
    rows: 1,
  },
];

/** The first change fields: the New change form's, stored in the draft under `change.<key>`. */
export const FIRST_CHANGE_FIELDS: OnboardingField[] = PROPOSE_FIELDS.map((field) => ({
  key: `change.${field.key}`,
  label: field.label,
  hint: field.hint,
  required: field.required,
  example: field.example,
  rows: field.key === 'problem' || field.key === 'scope' ? 3 : 2,
}));

/** Where an unsent draft is kept, so a reload loses nothing. Shared by the page and the dialog. */
export const DRAFT_KEY = 'stargaze.onboarding';

export type Answers = Record<string, string>;

export function readDraft(key = DRAFT_KEY): Answers {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? '{}') as unknown;
    return value && typeof value === 'object' ? (value as Answers) : {};
  } catch {
    return {};
  }
}

export function writeDraft(answers: Answers, key = DRAFT_KEY) {
  try {
    sessionStorage.setItem(key, JSON.stringify(answers));
  } catch {
    // No storage: the draft lives only while the page is open.
  }
}

export function clearDraft(key = DRAFT_KEY) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Nothing to clear.
  }
}

const filled = (answers: Answers, fields: OnboardingField[]) =>
  fields.filter((field) => answers[field.key]?.trim());

/** Whether the draft describes a first change. */
export const hasFirstChange = (answers: Answers) => filled(answers, FIRST_CHANGE_FIELDS).length > 0;

/** The steering answers: one `## <field>` heading per filled field, in the form's order. */
export function steeringText(answers: Answers): string {
  return filled(answers, ONBOARDING_FIELDS)
    .map((field) => `## ${field.label}\n${answers[field.key]!.trim()}`)
    .join('\n\n');
}

/** The whole request: the steering answers, then the first change when described (D4). */
export function onboardingText(answers: Answers): string {
  const change = filled(answers, FIRST_CHANGE_FIELDS).map(
    (field) => `### ${field.label}\n${answers[field.key]!.trim()}`,
  );
  const steering = steeringText(answers);
  return change.length === 0
    ? steering
    : `${steering}\n\n## First change\n\n${change.join('\n\n')}`;
}

/** The required fields of `fields` that are empty. The first change is required only once begun. */
export function missingFields(answers: Answers, fields: OnboardingField[]): string[] {
  if (fields === FIRST_CHANGE_FIELDS && !hasFirstChange(answers)) return [];
  return fields
    .filter((field) => field.required && !answers[field.key]?.trim())
    .map((field) => field.key);
}

/** One field: label, hint, the example, the text box and the missing-answer alert. */
export function FieldInput({
  field,
  idPrefix,
  value,
  missing,
  hintInside = false,
  onInput,
}: {
  field: OnboardingField;
  idPrefix: string;
  value: string;
  missing: boolean;
  /** Shows the hint as the empty box's placeholder instead of above it. */
  hintInside?: boolean;
  onInput: (value: string) => void;
}) {
  const id = `${idPrefix}-${field.key.replace('.', '-')}`;
  return (
    <div class="flex flex-col gap-1">
      <label for={id} class="font-semibold">
        {field.label}
        {field.required ? '' : ' (optional)'}
      </label>
      {!hintInside && (
        <p id={`${id}-hint`} class="text-sm text-text-muted">
          {field.hint}
        </p>
      )}
      {field.example && (
        <p id={`${id}-example`} class="text-sm whitespace-pre-line text-text-muted">
          Example: {field.example}
        </p>
      )}
      <textarea
        id={id}
        rows={field.rows}
        placeholder={hintInside ? field.hint : undefined}
        aria-describedby={hintInside ? undefined : `${id}-hint${field.example && ` ${id}-example`}`}
        aria-invalid={missing || undefined}
        class="rounded-md border border-border bg-surface p-2"
        value={value}
        onInput={(event) => onInput(event.currentTarget.value)}
      />
      {missing && (
        <p role="alert" class="text-sm text-warning">
          Describe the {field.label.toLowerCase()}.
        </p>
      )}
    </div>
  );
}
