# Proposal

## Why

The onboarding questionnaire shows every field on one page. A developer starting a new project gets no help on how much detail each answer needs, and the first change is always derived from the feature list, even when they already know what to build first. The user wants an optional guided path for empty projects that follows the guide's steps, with a filled example for every field and a final review before anything is sent (decided 2026-12-18).

## What Changes

- **Guided setup:** an optional popup that fills in the onboarding step by step, in four grouped steps that follow the guide:
  1. Product and features (required).
  2. Technical choices, all optional: stack, architecture, patterns, constraints, testing, artifact language.
  3. The first change: problem and scope, plus out of scope and constraints. The whole step is optional.
  4. A summary of every answer, editable in place, then Send.
- **Examples:** every field shows a filled example from one fictional project, so the expected detail is clear. The onboarding page shows the same examples, since both use one list of fields.
- **Where it is offered:** only in an empty project (no steering, no spec, and no active or archived change), from the guide's Steering step ("Set up step by step") and from the steering offer on the home page. It never opens by itself.
- **The request:** the answers go to the agent as one onboarding request, as today. When the first change is described, the agent proposes that change from its problem and scope, instead of deriving it from the features.
- The onboarding page with all fields at once stays, for those who prefer it. The page and the popup share one unsent draft.

## Capabilities

### New Capabilities
<!-- None: the guided setup is a way to fill the onboarding questionnaire. -->

### Modified Capabilities
- `project-onboarding`: adds the guided setup, its examples and its summary; the onboarding instructions for the agent take a described first change into account.

## Impact

- **Code:** `web/src/pages/onboarding.tsx` (an `example` per field, the first-change fields, the shared draft), a new guided setup dialog component, `web/src/components/tutorial.tsx` (the offer on the Steering step), `web/src/pages/home.tsx` (the steering offer), `web/src/app.tsx` (opening the dialog), and `src/stargaze/inbox.ts` (one more sentence in the onboarding instructions).
- **Tokens:** the onboarding instructions grow by about 30 tokens, sent once per project. A described first change adds only the user's own text.
- **Lightweight:** no new dependency, asset, network call or background work; nothing runs until the user sends. The web JavaScript grows by an estimated 1.5 to 2.5 KB gzip, while it is already at 53.6 of 54 KB: the budget needs a new figure, which the user approves before `size-budget.json` changes.
- **Other changes:** builds on the archived add-project-onboarding. Runs before add-visual-design, which will restyle the dialog with the rest of the dashboard and must add it to its screen inventory.
