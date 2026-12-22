# Design

## Context

- **Where state and review live today:**
  - `src/core/state.ts` derives a change state (planning, ready, in-progress, complete) from artifacts and task counts, inside the core model (`src/core/project.ts`). The core model has no review data.
  - Review state comes from the reviews store in `src/stargaze/reviews.ts` (one JSON file per round in `<change>/.stargaze/reviews/`). The server attaches it per change in `src/server/reviews.ts`.
  - Groups (`src/core/groups.ts`) derive member states from the core change state.
- **Web:**
  - `web/src/theme/states.tsx` is the only place that decides how a state looks, and `npm run lint:colors` enforces that.
  - Web JS is 59.5 of 62.0 KB gzip.
- **Existing gate-like behavior:** the archive dialog has an "Archive anyway" checkbox for open tasks and pending, stale or changes-requested reviews. NextStepLine suggests actions but never blocks.

See proposal.md for the why, and the specs for the behavior. The dashboard layout follows `harness-ui-plan.md` (sections 1–4), approved with option A for each design question.

## Goals / Non-Goals

**Goals:**
- One function decides the phase, and one decides each gate. Server and page use the same result.
- Gates are enforced on the server, so a stale page or another client cannot skip them silently.
- No new dependency and no background work.

**Non-Goals:**
- The Verifying phase and the verify condition of the archive gate. They come with `add-verify-checks`.
- Artifact-scoped approval for the implement gate: only the whole-change approval opens it.
- The rest of the Project page (checks, phase rules, instruction files). Later changes add those sections.
- Gating actions other than implement and archive.

## Decisions

### Phase derived on the server, from core state plus review

- **Where it lives:**
  - A pure function `derivePhase(state, tasks, review)` in a new `src/core/phase.ts`.
  - The core change state stays as the input: it already encodes "planned" and the task counts.
  - The server computes the phase where it already attaches the review summary (`src/server/reviews.ts`), and adds `phase` to the change list items and to the change detail.
- **The rule order:**
  1. Planning: not planned, or review is changes-requested and no task is done or in progress.
  2. Ready to archive: tasks > 0 and all done.
  3. Applying: any task done or in progress.
  4. Approved: review approved.
  5. In review: otherwise.
- **Alternative considered:** moving reviews into the core model. That is a larger refactor of the reader and its refresh scopes, for no user-visible gain.
- **Groups:** `groupsOf`/group resolution takes a lookup from change id to phase, so member states become phases plus `archived` and `planned`. A member counts as done when it is Ready to archive or archived.

### Gates computed once, returned with each change

- **Gate results:** `src/core/gates.ts` has `implementGate(change)` and `archiveGate(change)`. Each returns `{ open: boolean, missing: string[] }` from the phase inputs. The missing items are short sentences, such as "The plan is not approved yet" or "2 tasks are not done".
- **What the client gets:** the server adds `gates: { implement, archive }` and `gateSkipped: boolean` to the list item and the change detail.
  - The page builds the notice from these results; it never re-derives them.
  - Combined with the project's gate settings (`GET /api/gates`), the page decides whether a click shows the notice.
- **Enforcement:**
  - `POST /api/requests` with `kind: 'implement'` and `POST /api/changes/:id/archive` check the gate on the server.
  - When the gate is enabled and closed, they answer `409` with `{ gate, missing }`, unless the body has `continueAnyway: { reason?: string }`. In that case the server writes the skip record first, then acts.
  - Only the implement kind is gated. Verify, revise, explore, other and archive-by-agent requests are not.
- **Alternative considered:** client-only gates. They are simpler, but a second tab or the request API would bypass them, and the plan relies on "gate escapes" being measurable.

### Gate skip records

- **File:** one JSON file per skip in `<change>/.stargaze/gates/`, named `<ISO time>-<gate>.json`, with `{ gate, at, missing, reason? }`. This mirrors the reviews store: separate files merge cleanly in git, and they move with the change on archive, because the archive moves the whole folder.
- **`gateSkipped`:** true when the folder holds any record. The file watcher's change scope already covers the change folder. A new refresh scope `gates:<id>` (like `reviews:<id>`) refreshes the list without re-reading task files.

### Project gate settings

- **File:** `openspec/.stargaze/gates.yaml`, with `implement: true|false` and `archive: true|false`, read on each request like `groups.yaml`, using the existing `yaml` dependency.
  - Missing file or missing key: enabled.
  - An unreadable file: both enabled, plus a warning.
- **API:**
  - `GET /api/gates` returns `{ implement, archive, warning? }`.
  - `POST /api/gates` takes a partial object, writes the whole file, and refreshes.
- **Alternative considered:** browser storage, like the agent choice. Rejected, because gates are a project policy the team should share. This is the same reasoning as the approved `checks.yaml` decision.

### Web: phases in the registry, one track component

- **States:**
  - `PHASE_STATES` replaces `CHANGE_STATES` in `states.tsx`, with theme hues: Planning violet (pencil), In review cyan (scan-eye), Approved blue (badge-check), Applying amber (loader-circle), Ready to archive green (circle-check).
  - `MEMBER_STATES` spreads `PHASE_STATES` plus archived and planned.
  - Progress bars keep `bg-progress`.
- **`PhaseTrack`** (`web/src/components/phase-track.tsx`) has a `size` of `compact` or `large`.
  - Passed marks are filled in a new `--color-done` token (Blue Energy, `#4a8fe7`, as decided for the accents), deepened in light mode if it fails 3:1 against the surface. The current mark is an accent ring, and later marks are outlined.
  - It has `role="img"` and an `aria-label` such as "Phase: Applying, 4 of 5".
  - The new token joins the contrast test.
- **`GateNotice`** (`web/src/components/gate-notice.tsx`) is inline and placed under the button that opened it. It has the missing lines, a fix link, Continue anyway and a reason field. It has no state of its own beyond the reason text: the caller decides what "continue" does.
- **Home:** blocks follow phase order, with a hint sentence per phase. Each row gets the compact track and the "gate skipped" mark (outline badge, triangle-alert icon).
- **Change page:**
  - The header gets the large track.
  - `RequestBar` orders its buttons with the next step's action as primary.
  - Implement and Archive go through the gate check before opening their form or dialog.
- **Archive dialog:** it lists the archive gate's conditions as met or missing. "Continue anyway" with a reason replaces the "Archive anyway" checkbox.
- **NextStepLine:** maps phase to next step. Its Implement button goes through the same gate check.
- **Project page:** a new nav item and a `/project` route, loaded on demand with a dynamic `import()` so it stays out of the main bundle. It has one section, Gates, with two switches.

### Size

- **Expected growth:** about +1.5 KB gzip in the main bundle (track, notice, registry and page changes) and about 1 KB for the Project chunk. Main JS should stay under the 62.0 KB budget.
- **If it does not:** the tasks stop and ask before changing `scripts/size-budget.json`.
- **What happened:** the change added about 3.5 KB gzip in all, more than estimated. After trimming the Project page text and an unused prop, the developer approved raising the budget from 62.0 to 63.0 KB (64512 bytes). Trimming further would have meant changing the approved designs.
- **Lighter alternative considered:** no Project page, with gates turned off by editing the YAML by hand. Rejected, because the plan and the UI plan place gate settings in the dashboard.

## Risks / Trade-offs

- [Changes already being implemented without approval show Applying, and archiving them now asks for Continue anyway] → This is intended. The notice names the missing approval, and one click with a reason gets past it.
- [Never-reviewed changes now need consent to archive, which they did not before] → Same reason: review before archive is the practice the dashboard steers toward. The gate can be turned off per project.
- [Agents can still implement from a terminal without approval] → The gates cover the dashboard and its API only. `add-phase-permissions` and the change record handle the rest later.
- [Group "done" moves from complete to Ready to archive] → Same meaning for tasks, so it causes no visible change for v1-style groups.
- [Clients built before this change send archive without `continueAnyway` and now get 409] → The page and server ship together, so no other client exists.

## Migration Plan

- **No data migration.** Projects without `gates.yaml` get both gates enabled, and existing review rounds keep working.
- **Rollback:** revert the change. The `.stargaze/gates/` records and `gates.yaml` are then ignored files.
