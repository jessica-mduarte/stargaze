# Proposal

## Why

Stargaze is for developers who know architecture, and it should keep them using OpenSpec well, not only show what exists. Today the dashboard is silent about the habits that make OpenSpec pay off:
- steering that stays current;
- small, focused changes;
- plans reviewed before they are applied;
- specs that pass validation.

Most of these problems can already be seen in what the reader parses, at no cost in tokens.

## What Changes

- **Project health:** a list on the home page of problems found in the project, each with what it means and a button that asks the agent to fix it. Found by the reader at no cost:
  - steering missing;
  - a context so long that it costs tokens on every artifact;
  - a main spec whose Purpose is still "TBD";
  - an active change with no tasks;
  - an active change unchanged for 14 days;
  - two active changes that change the same requirement.
- **Strict validation:** a "Validate" button runs the user's own `openspec validate --all --strict`, with no tokens, and lists each failure with its fix button.
- **Next step:** each active change shows one line saying what to do next in the OpenSpec cycle (finish the plan, review it, revise after review comments, implement, verify, archive), with the button that does it.
- **Change too big:** a change with a Large spec impact or more than 25 tasks shows a hint to split it, with a button that asks the agent to suggest a split.
- **Steering after archive:** after archiving from the dashboard, Stargaze asks whether the change settled a decision future work must follow. If so, it asks the agent to update the steering in `openspec/config.yaml`.
- **The "Other" request** can be about the whole project, not only a change, so health fixes outside a change can be sent.

## Capabilities

### New Capabilities
- `practice-guidance`: project health checks, strict validation on demand, the next-step line, the split hint, and the steering question after archive.

### Modified Capabilities
- `agent-requests`: "Request kinds" lets "other" requests be about the project. The delta is written after add-project-onboarding is archived, since that change also modifies "Request kinds" (task 1.1).

## Impact

- **Code:**
  - `src/core/`: health checks on the model the reader already builds.
  - `src/server/`: `/api/health`, and `/api/validate`, which runs the CLI the way archive does.
  - `src/stargaze/inbox.ts`: the workflow line of an "other" request without a change.
  - Web: the health list on the home page, the next-step line on change pages and home rows, the split hint, and the steering question in the archive dialog.
- **Depends on:**
  - add-project-onboarding: steering detection, and its "Request kinds" delta.
  - add-dashboard-actions and add-dashboard-session (archived): requests and running the CLI.
- **Affects:**
  - add-visual-design: its screen inventory gains the health list, the next-step line and the split hint.
  - The v1 order in `openspec/config.yaml`, updated by add-project-onboarding.
- **Lightweight:**
  - No new dependency.
  - Health checks reuse the reader's model and recompute only when the project changes, which already triggers a re-read; no polling.
  - Validation runs only when the user presses the button.
  - Web JavaScript grows by an estimated 1–2 KB gzip, measured during apply against the budget.
