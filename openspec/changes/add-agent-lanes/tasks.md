# Tasks

## 1. Lane model

- [ ] 1.1 Add `src/core/lanes.ts`: read and write `openspec/.stargaze/lanes.yaml` (lane id, agent, model), default to one lane when the file is missing, and verify with a unit test for missing file, two lanes and a bad file
- [ ] 1.2 Add lane ids and their validation, and verify a test rejects a lane whose agent is not in the supported list

## 2. Request scope and waiting reason

- [ ] 2.1 Add optional `lane` and `scope` fields to the request file in `src/stargaze/requests.ts`, and derive `scope` for explore, revise, propose and verify (change folder) and implement, other (project code), and verify old files without the field read as project code, with a test
- [ ] 2.2 Add the duplicate check to `createRequest`: refuse a second implement request for a change with a queued or running one, with HTTP 409 naming the existing id and a `replaceable` flag when that request is queued, and verify with a test in `test/server/requests-api.test.ts` for queued, running and replaceable cases

## 3. Dispatcher

- [ ] 3.1 Change `src/stargaze/dispatch.ts` to pick the first free lane that accepts the request's kind, keeping oldest-first order, and verify with a test that two read-only requests start in two lanes
- [ ] 3.2 Apply the scope rule: no project-code request starts while another runs, and a change-scope request waits behind one on the same change folder; verify with tests for both cases
- [ ] 3.3 Write the waiting reason (`no-lane`, `code-running`, `scope-conflict`, `no-agent`) into the request file, and verify the reason changes when the blocking request finishes
- [ ] 3.4 Repeat the duplicate check at dispatch, so a duplicate created from a terminal session is not run twice; verify with a test

## 4. Sessions per lane

- [ ] 4.1 In `src/server/server.ts`, replace the single `session` variable with a map of lane id to `AgentSession`, and keep the existing single-lane behavior when no lanes file exists; verify the existing session tests still pass
- [ ] 4.2 Pass the lane's model into the agent command for each driver that supports a model flag, and fall back to the agent's default when the agent has none; verify with the existing driver tests and one new test per driver
- [ ] 4.3 Route the session endpoints by lane (`/api/session/:lane/...`), keeping the same local-only guard; verify in `test/server/session-api.test.ts`

## 5. Dashboard

- [ ] 5.1 Show each lane's session state in the session panel and the top-bar button, with "Start session" per lane; verify with a web test
- [ ] 5.2 Add a lane picker (add, remove, choose agent and model) that refuses an agent not installed; verify with a web test
- [ ] 5.3 Show the waiting reason on each queued request in the request list and on the Home page's latest agent actions; verify with a web test for each reason
- [ ] 5.4 Show the duplicate refusal with "Cancel the queued request and send this one" when the existing request is queued, and with no button when it is running; verify with a web test for both

## 6. Docs and checks

- [ ] 6.1 Update `docs/actions.md` and `docs/guidance.md` for lanes, the one-implement rule and the waiting reasons
- [ ] 6.2 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass

## Workflow follow-up

- Archive `add-workflow-phases` and `add-session-tool-allow` before applying this change, since this change depends on the request and session code they touch.
- Decide with the user whether change 8 (`add-parallel-changes`, git worktrees) comes after this change.
