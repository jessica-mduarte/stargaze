# Proposal

## Why

Today a change shows two separate badges, a state (Planning, Ready, In progress, Complete) and a review state, and nothing stops implementing an unreviewed plan except a suggestion. This is the first step of v2, which makes Stargaze the outer loop of OpenSpec work (`harness-plan.md`): one phase per change that says where it is in the lifecycle, and gates that steer toward review before apply without ever blocking an experienced developer.

## What Changes

- Each active change gets a **phase**, derived from its files and its review state, never stored: Planning → In review → Approved → Applying → Ready to archive. The Verifying phase between Applying and Ready to archive comes with `add-verify-checks`.
- **BREAKING (dashboard):** the phase replaces the change state everywhere the state was shown: badges, the home page blocks, group pages and group progress. The review badge stays as detail.
- A **phase track** (the five phases as a row, the current one marked) on every home row and, larger and labelled, on the change page.
- The home change list is **grouped by phase**, in workflow order.
- The change page's Actions bar and the NextStepLine become **phase-aware**: the suggested action is the primary button, the others stay available.
- **Gates**, on by default:
  - **Implement** waits for an approved plan.
  - **Archive** waits for all tasks done and an approved plan.
  - A gated button stays clickable. Clicking it shows a notice with what is missing, a link to fix it, and **Continue anyway** with an optional reason. A skip is recorded in the change's `.stargaze/` folder and the change shows "gate skipped".
  - The server enforces the same gates on implement requests and on archive, so the rule holds even when the page is bypassed.
- **BREAKING (dashboard):** the archive dialog's "Archive anyway" checkbox is replaced by the archive gate and its Continue anyway.
- A new **Project** page in the top bar, starting with one section, **Gates**, where each gate can be turned off for the project. The setting is stored in `openspec/.stargaze/gates.yaml`.

## Capabilities

### New Capabilities

- `workflow-phases`: the phase of a change, how it is derived and shown (phase track), the gates on implement and archive, gate skips and their records, and the project's gate settings.

### Modified Capabilities

- `progress-overview`: the home page groups active changes by phase instead of state; the summary counts follow.
- `change-groups`: member states use phases; a member counts as done when it is ready to archive or archived.
- `practice-guidance`: the next step for each change follows from its phase.
- `cli-actions`: the archive confirmation uses the archive gate and Continue anyway instead of the "Archive anyway" checkbox.
- `dashboard-appearance`: phases join the consistently presented states, and the navigation adds the Project page.

## Impact

- **Code:**
  - `src/core/state.ts`: the phase derivation.
  - `src/server/`: phase on each change, gate checks on `POST /api/requests` (kind implement) and `POST /api/changes/:id/archive`, a gate-skip store, and `GET`/`POST /api/gates`.
  - `web/src/theme/states.tsx`: `PHASE_STATES` replaces `CHANGE_STATES`.
  - Web: home, change page, group page, NextStepLine, archive dialog, a new Project page and the top bar.
- **Depends on:** nothing new; v1 is archived. Builds on the reviews store (`add-artifact-approvals`) and the archive action (`add-dashboard-actions`).
- **Affects later v2 changes:**
  - `add-verify-checks` adds the Verifying phase and the verify condition to the archive gate.
  - `add-phase-permissions` uses the phase.
  - `add-stepwise-apply` builds on the Implement gate.
  - `add-change-record` lists gate skips.
- **Lightweightness:** no new dependency, asset or background work. Phases are computed when the project model is built, as states are today. The web bundle grows (phase track, gate notice, Project page): web JS is at 59.5 of 62.0 KB gzip, so the Project page loads on demand as a separate chunk, and the design states the expected size.
- **Files in user projects:** new `.stargaze/gates/` records inside change folders (next to `.stargaze/reviews/`) and an optional `openspec/.stargaze/gates.yaml`.
