# Tasks

## 1. Lanes and scopes

- [ ] 1.1 Add `src/core/lanes.ts`: read and write `openspec/.stargaze/lanes.yaml` (lane id and agent), one lane when the file is missing, and refuse an unknown agent or a repeated id; verify with a unit test for a missing file, two lanes and a bad file
- [ ] 1.2 Add the optional `lane` and `scope` fields to `src/stargaze/requests.ts` and derive the scope from kind and change (design D3); verify with a test for every kind, with and without a change, and for an old file without the field
- [ ] 1.3 Add the rule that decides whether a queued request can start and what blocks it (design D4, D5) as one function without side effects; verify with a unit test for each pair of scopes, a request behind a conflicting queued one, and an archive that is not overtaken

## 2. Sessions per lane

- [ ] 2.1 Replace the single `session` in `src/server/server.ts` with one session per lane, with usage, completion, idle stop and shutdown for each; verify the existing session tests pass with one lane, and that stopping the server ends the processes of two lanes
- [ ] 2.2 Route the session endpoints by lane with the same guard, add the lane id to session events, and move the web client to the new paths; verify in `test/server/session-api.test.ts` and `web/src/components/session.test.tsx`
- [ ] 2.3 Add `GET /api/lanes` and the endpoints to add, change and remove a lane, refusing an agent that is not installed, a change while the lane's session runs, and removing the last lane; verify a server test for each

## 3. Dispatch to lanes

- [ ] 3.1 Make `src/stargaze/dispatch.ts` start every queued request the rule allows, each in the first free lane; verify in `test/stargaze/dispatch.test.ts` that two read-only requests start in two lanes, that two code requests do not, and that delivery to a terminal session is unchanged with no lane running
- [ ] 3.2 Return the new waiting reasons from `GET /api/requests`, and verify in `test/server/requests-api.test.ts` each reason and that it changes when the blocking request finishes
- [ ] 3.3 Extend the duplicate implement check to every lane's current request, and verify a test with the existing request running in the second lane

## 4. Dashboard

- [ ] 4.1 Confirm the lane layout with the developer (session button, panel and lane picker), because harness-ui-plan.md does not cover it, and record the decision in design.md
- [ ] 4.2 Show each lane's state in the top bar and the panel, with "Start session" and a conversation per lane; verify a web test with one lane looking as before, and with one lane waiting for an answer while another works
- [ ] 4.3 Add the lane picker (add, remove, choose the agent), and verify a web test for an agent that is not installed and for a running lane that cannot be changed
- [ ] 4.4 Show the new waiting reasons in the request list and on the Home page, and verify a web test for each
- [ ] 4.5 Describe lanes and what can run together in `docs/actions.md`, and `lanes.yaml` in `docs/privacy.md`; verify `test/docs.test.ts` passes

## 5. Check

- [ ] 5.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, then on a copy of this repo run two real lanes: an implement in one and an explore in the other, with a second implement waiting

## Workflow follow-up

- Apply after `hold-queued-requests` and `refuse-duplicate-implement` are archived.
- Archive this change before applying `add-lane-models`.
- Decide with the user whether change 8 (`add-parallel-changes`, git worktrees) comes after this change.
