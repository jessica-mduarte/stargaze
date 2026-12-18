# Tasks

## 1. Plan updates

- [ ] 1.1 After add-project-onboarding is archived, add a MODIFIED delta of `agent-requests` to this change: "Request kinds" allows an "other" request about the project, with no change, created from health fixes (D6). Verify that `openspec validate add-practice-guidance --strict` and `openspec validate --all` pass

## 2. Health

- [ ] 2.1 Add `healthProblems` in `src/core/health.ts` with the six checks and their fixes (D1). Verify with unit tests per check, including the 2,000-character and 14-day edges, overlap on MODIFIED vs ADDED-only, and a healthy project returning nothing
- [ ] 2.2 Add `GET /api/project-health`, invalidated with the project scopes, and the "other" request without a change in `src/stargaze/inbox.ts` (D6). Verify with server tests that problems appear and disappear as fixture files change, and a unit test of the project-level workflow line
- [ ] 2.3 Add the health list on the home page: grouped, collapsed beyond five, each with its message and fix button, hidden when empty. Verify with component tests: each fix sends the right request, the steering fix links to `/onboarding`, and a healthy project shows nothing

## 3. Validation

- [ ] 3.1 Add `POST /api/validate` (D2). Verify with server tests using a fake CLI (all valid, failures, timeout, concurrent calls, no CLI) and a real-CLI test skipped when the CLI is not installed
- [ ] 3.2 Add the Validate button and its result on the home page. Verify with component tests: the running state, all valid with the count, failures with fix buttons sending revise or other requests, and install guidance without a CLI

## 4. Change guidance

- [ ] 4.1 Add `nextStep` (D3) and show it on the change page and in home rows. Verify with unit tests for each row of the spec table, including changes-requested before the others, and component tests that each action sends the right request or opens the right page
- [ ] 4.2 Add the impact label to the change response and the split hint (D4). Verify with a server test of the field and component tests: Large impact, 26 tasks, a small change without the hint, and the explore request sent
- [ ] 4.3 Add the steering question to the archive dialog (D5). Verify with component tests: Yes sends the request for the archived change, No sends nothing, and the question appears only after a successful archive

## 5. Docs and checks

- [ ] 5.1 Update the README and `docs/actions.md` with project health, validation, next steps, the split hint and the steering question. Verify the docs tests pass
- [ ] 5.2 Run `npm run build` and `npm run size`. If web JavaScript exceeds the budget, ask the user to approve the exact new figure before changing `size-budget.json`. Verify `npm run size` passes
- [ ] 5.3 Check on this repository with the real CLI: the health list, Validate, the next step of the active changes, and the steering question after archiving a fixture change in a copy. Record the result in the design
- [ ] 5.4 Run `npm run lint`, `npm test` and `npm run size` on Windows and Linux CI (the user pushes). Verify both jobs pass

## Workflow follow-up

- Archive this change with `openspec archive add-practice-guidance` after review, before applying add-visual-design.
