# Design

## Context

- The reader already builds a model with what the checks need:
  - each change's deltas (added, modified, removed and renamed requirements per capability);
  - tasks, `lastModified` (newest file in the change folder) and artifact status;
  - the main specs.
- `specImpact(change)` in `src/server/server.ts` already gives the home rows their Large/Medium/Small label.
- Review state is per change: `none`, `pending`, `approved`, `stale`, `changes-requested`.
- The archive dialog already runs the CLI and shows the outcome (`src/server/archive.ts`).
- Steering detection comes from add-project-onboarding (its D4).

## Goals / Non-Goals

**Goals:**
- Point out the practice problems that are cheap to detect, at the place where the user acts.
- Every fix goes through the agent as a normal request, so the user sees and approves it.

**Non-Goals:**
- Blocking any action. Hints and health problems never disable a button.
- Settings for the thresholds. They are constants for v1.
- Checks that need the agent or reading code.

## Decisions

### D1. Health checks are a pure function of the model
- `src/core/health.ts` exports `healthProblems(model, config, now)` and returns a list of `{ id, check, message, target, fix }`.
- **The fix field** holds a request to send (kind, change, text), or a link (for missing steering: `/onboarding`).
- **Checks and thresholds:**
  - context longer than 2,000 characters;
  - Purpose starting with `TBD`;
  - an active change with zero tasks: its tasks file is written but holds no checkbox. A change still being planned (no tasks file yet) is left to the next-step line (D3), so planning changes are not flagged as problems (decided during apply, task 2.1);
  - no change for 14 days, from `lastModified`;
  - overlap: two active changes whose MODIFIED, REMOVED or RENAMED-from entries name the same requirement of the same capability. ADDED-only overlaps are left out, since they do not conflict on archive.
- **Served by** `GET /api/project-health`, recomputed only when the model changes. It is invalidated with the same scopes as `/api/project`, so the live update reaches it without new events.
- **Alternative:** running `openspec validate` on every change. Rejected: it spawns a process on each file change, which goes against keeping Stargaze light. Validation stays on demand (D2).

### D2. Validation on demand
- `POST /api/validate` runs `openspec validate --all --strict --json`:
  - spawned like archive: no shell, the found command, a 60 s timeout, one run at a time.
- It returns the CLI's `items` (only the failing ones, with their issues) and the total checked. The result is not cached: the dashboard shows it until the next run or page load.
- Fix buttons:
  - a failing change sends a revise request for it, with the issue lines as text;
  - a failing spec sends a project "other" request.

### D3. Next step is computed in the browser
- A pure function `nextStep(change, review)` in `web/src/` maps the situation to `{ label, action }`. It applies the first match, in the spec table's order:
  1. Review state `changes-requested` comes first, because it overrides the other planning states.
  2. Missing planning artifacts: a revise request, "Write the missing planning artifacts: <names>".
  3. All present and not approved: link to the first unapproved document.
  4. Approved with open tasks: an implement request.
  5. All done: verify, and the archive button.
- Approvals stay optional (artifact-approvals), so "review the plan" is a suggestion. The implement button stays available next to it.
- **Alternative:** computed on the server. Rejected: the browser already has every input, and it saves a field on every list response.

### D4. Split hint
- The same `specImpact` label, which is already in home rows and is now added to the change response, plus the task count.
- The threshold is Large impact (10+ requirements) or more than 25 tasks.
- The button sends an explore request for the change: "Suggest how to split this change into smaller changes that can be archived separately."

### D5. Steering question after archive
- The archive dialog's success step adds the question "Did this change settle a decision future work must follow?" with Yes and No.
- Yes sends an "other" request for the archived change: "Update `openspec/config.yaml` with the decisions of this change that future changes must follow: add constraints to `context` or `rules`, keep it short, and do not copy the change's content."
- The change is no longer active once archived, so the request has no change and names the archive folder instead. The dialog closes when the archive moves the change, so the question is kept in session storage and asked on the archived change's page (decided during apply, task 4.3).
- **Alternative:** asking the agent to decide whether anything belongs in the steering every time. Rejected: it spends tokens after every archive, even when nothing changed.

### D6. "Other" about the project
- The project-level health fixes need an "other" request without a change. Its workflow line becomes "About this project: do what the text below asks."
- The `agent-requests` delta is written after add-project-onboarding is archived, because both changes modify "Request kinds" and the second delta must start from the first one's result (task 1.1).

## Check on this repository (task 5.3)

With the real OpenSpec CLI, 2026-12-18:
- Project health on this repository found one real problem: its own context is 2,070 characters, over the 2,000 limit. It is left for the user to decide.
- Validate took under a second and found a real issue: the "Next step for each change" requirement of this change had grown over 500 characters. It was shortened.
- Next steps: both active changes are "Implement the remaining tasks" (tasks started, no approval). `add-visual-design` touches 18 requirements, so its page shows the split hint.
- In a copy of the sample fixture, `add-export` was archived from the dashboard, and the steering request (project-level "other") was accepted and queued. The Yes and No clicks are covered by component tests; they were not clicked in a browser.
- Web JavaScript is 53.5 KB of the 54 KB budget, so add-visual-design will likely need a budget decision.

## Risks / Trade-offs

- [Too many problems on a large, older project feel like noise] → The list is grouped by check and collapsed beyond five items. Every item has its fix button, so the list can be worked down.
- [The 14-day rule flags changes the user parked on purpose] → The message says "unchanged for N days" and offers "ask where it stands", not an error tone. Ignoring it has no effect.
- [Budget, 48.4 of 50 KB before add-project-onboarding] → Measured during apply. A raise needs the user's approval of the exact figure.
