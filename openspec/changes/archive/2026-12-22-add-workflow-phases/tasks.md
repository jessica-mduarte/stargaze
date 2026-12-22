# Tasks

## 1. Test runner

- [x] 1.1 Find out why every test file fails with "Vitest failed to find the current suite" on this machine (Node 26.15, vitest 5.1.2), fix it without changing dependencies (or stop and ask the developer if a dependency change is needed), and verify `npm test` passes on the unchanged code before starting group 2

## 2. Phase and gates in the core

- [x] 2.1 Add `src/core/phase.ts` with `Phase` and `derivePhase(state, tasks, review)` following the rule order in design.md, and verify `test/core/phase.test.ts` covers every scenario of "Phase of a change", including unknown schema and changes requested after work started
- [x] 2.2 Add `src/core/gates.ts` with `implementGate` and `archiveGate` returning `{ open, missing }` with the missing sentences, and verify tests cover open, missing approval, open tasks, and both missing together
- [x] 2.3 Make group member states use the phase (a phase lookup passed into group resolution), counting Ready to archive or archived as done and as not current, and verify the updated `test/core/groups.test.ts` scenarios from the change-groups delta pass

## 3. Server: phase, gate records, settings, enforcement

- [x] 3.1 Add `phase`, `gates` and `gateSkipped` to the change list items and change detail (`src/server/reviews.ts` and the routes that use it), update `web/src/api/types.ts`, and verify `test/api-types.test.ts` and a server test show the phase of a fixture change in each phase
- [x] 3.2 Add the gate-skip store (`<change>/.stargaze/gates/<time>-<gate>.json` with gate, at, missing, reason) and a `gates:<id>` refresh scope in the watcher, and verify a test writes a record, reads `gateSkipped: true`, and sees the list refresh without re-reading tasks
- [x] 3.3 Add `openspec/.stargaze/gates.yaml` reading and writing with `GET`/`POST /api/gates` (missing file means enabled; unreadable file means enabled plus a warning), and verify `test/server/gates-api.test.ts` covers default, turning a gate off, and an invalid file
- [x] 3.4 Enforce the implement gate on `POST /api/requests` (kind implement only): `409 { gate, missing }` without `continueAnyway`, record then queue with it, no check when the gate is disabled; verify in `test/server/requests-api.test.ts`
- [x] 3.5 Enforce the archive gate on `POST /api/changes/:id/archive` the same way, and verify in `test/server/archive-api.test.ts`, including that the skip record ends up in the archived change's folder

## 4. Web: registry, track, notice

- [x] 4.1 Replace `CHANGE_STATES` with `PHASE_STATES` (hues and icons from design.md), rebuild `MEMBER_STATES` from it, and verify `web/src/theme/states.test.tsx` and `npm run lint:colors` pass
- [x] 4.2 Add the `--color-done` token in both modes (deepened in light mode if needed) to `theme.css` and to the pairs in `test/theme-contrast.test.ts` at 3:1 against the surface, and verify the contrast test passes
- [x] 4.3 Add `PhaseTrack` (compact and large, accessible name "Phase: X, N of 5"), and verify a component test renders passed, current and later marks for Applying in both sizes
- [x] 4.4 Add `GateNotice` (missing lines, fix link, Continue anyway with an optional reason, close), and verify a component test that Continue anyway calls back with the reason and close sends nothing

## 5. Web: pages

- [x] 5.1 Home: group blocks by phase in workflow order with a hint per phase, add the compact track and the "gate skipped" mark to each row, and verify `web/src/pages/home.test.tsx` covers block order, counts and the mark
- [x] 5.2 Change page: large track in the header, phase-aware Actions bar (next step primary), Implement through the gate check with the notice, and verify `web/src/pages/change.test.tsx` covers Implement on an In review change (notice, then Continue anyway sends the request with the reason) and on an Approved change (form opens)
- [x] 5.3 NextStepLine: map phase to next step per the practice-guidance delta, route its Implement through the gate check, and verify `web/src/components/next-step.test.tsx`
- [x] 5.4 Archive dialog: list the archive gate conditions as met or missing, replace "Archive anyway" with Continue anyway and a reason when the gate is enabled and closed, archive directly when disabled, and verify a test for each scenario in the cli-actions delta
- [x] 5.5 Group page and group section: show member phases with `MEMBER_STATES`, and verify `web/src/pages/group.test.tsx`
- [x] 5.6 Project page: "Project" nav item, `/project` route loaded with a dynamic `import()`, Gates section with two switches calling `POST /api/gates` and showing the file warning, and verify a test toggles a switch and the nav marks Project as current

## 6. Docs and integration

- [x] 6.1 Update `docs/actions.md` (archive gate and Continue anyway instead of Archive anyway) and `docs/guidance.md` (phases, gates, the Project page and `gates.yaml`), and verify `test/docs.test.ts` passes
- [x] 6.2 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass with main JS under the 62.0 KB budget (stop and ask before changing `scripts/size-budget.json`)
- [x] 6.3 Run the dashboard on this repo and a fixture project, and check by hand that each phase, the track, both gate notices, a recorded skip with its mark, and the Project page toggles work in light and dark mode

## Workflow follow-up

- Review the implementation, then archive `add-workflow-phases` before applying `add-verify-checks`.
