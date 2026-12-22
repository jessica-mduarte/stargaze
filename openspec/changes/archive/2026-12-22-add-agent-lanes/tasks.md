# Tasks

## 1. Lanes and scopes

- [x] 1.1 Add `src/core/lanes.ts`: read and write `openspec/.stargaze/lanes.yaml` (lane id and agent), one lane when the file is missing, and refuse an unknown agent or a repeated id; verify with a unit test for a missing file, two lanes and a bad file
- [x] 1.2 Add the optional `lane` and `scope` fields to `src/stargaze/requests.ts` and derive the scope from kind and change (design D3); verify with a test for every kind, with and without a change, and for an old file without the field
- [x] 1.3 Add the rule that decides whether a queued request can start and what blocks it (design D4, D5) as one function without side effects; verify with a unit test for each pair of scopes, a request behind a conflicting queued one, and an archive that is not overtaken

## 2. Sessions per lane

- [x] 2.1 Replace the single `session` in `src/server/server.ts` with one session per lane, with usage, completion, idle stop and shutdown for each; verify the existing session tests pass with one lane, and that stopping the server ends the processes of two lanes
- [x] 2.2 Route the session endpoints by lane with the same guard, add the lane id to session events, and move the web client to the new paths; verify in `test/server/session-api.test.ts` and `web/src/components/session.test.tsx`
- [x] 2.3 Add `GET /api/lanes` and the endpoints to add, change and remove a lane, refusing an agent that is not installed, a change while the lane's session runs, and removing the last lane; verify a server test for each

## 3. Dispatch to lanes

- [x] 3.1 Make `src/stargaze/dispatch.ts` start every queued request the rule allows, each in the first free lane; verify in `test/stargaze/dispatch.test.ts` that two read-only requests start in two lanes, that two code requests do not, and that delivery to a terminal session is unchanged with no lane running
- [x] 3.2 Return the new waiting reasons from `GET /api/requests`, and verify in `test/server/requests-api.test.ts` each reason and that it changes when the blocking request finishes
- [x] 3.3 Extend the duplicate implement check to every lane's current request, and verify a test with the existing request running in the second lane

## 4. Dashboard

- [x] 4.1 Confirm the lane layout with the developer (session button, panel and lane picker), because harness-ui-plan.md does not cover it, and record the decision in design.md
- [x] 4.2 Show each lane's state in the top bar and the panel, with "Start session" and a conversation per lane; verify a web test with one lane looking as before, and with one lane waiting for an answer while another works
- [x] 4.3 Add the lane picker (add, remove, choose the agent), and verify a web test for an agent that is not installed and for a running lane that cannot be changed
- [x] 4.4 Show the new waiting reasons in the request list and on the Home page, and add Notices to the Home page (design D9); verify a web test for each
- [x] 4.5 Describe lanes and what can run together in `docs/actions.md`, and `lanes.yaml` in `docs/privacy.md`; verify `test/docs.test.ts` passes
- [x] 4.6 Confirm the look of the resize handles with the developer, then make the conversation window resizable (design D10) and describe it in `docs/actions.md`; verify web tests for dragging, arrow keys, the limits, the double-click reset, the remembered size and no handles on a phone, and that `npm run size` passes (ask the developer before raising the budget)
- [x] 4.7 List only installed agents in the "Add lane" form, with no agent choice when one is installed (design D11), and update `docs/actions.md`; verify web tests for one and for two installed agents, and that the server's refusal is shown

## 5. Check

- [x] 5.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, then on a copy of this repo run two real lanes: an implement in one and an explore in the other, with a second implement waiting
- [x] 5.2 After 4.6 and 4.7, run `npm run lint`, `npm test`, `npm run build` and `npm run size` again, then in a real browser resize the window, reload, and add a lane; verify the size is kept and no missing agent is listed

## Workflow follow-up

- Apply after `hold-queued-requests` and `refuse-duplicate-implement` are archived.
- Archive this change before applying `add-lane-models`.
- Decide with the user whether change 8 (`add-parallel-changes`, git worktrees) comes after this change.
