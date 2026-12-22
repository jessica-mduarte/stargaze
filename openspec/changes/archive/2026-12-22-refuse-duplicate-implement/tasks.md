# Tasks

## 1. Server

- [x] 1.1 Expose the dashboard session's current request id, and verify in `test/stargaze/session.test.ts` that it is set during a request's turn and empty after the turn, a stop or an unexpected end
- [x] 1.2 Refuse a duplicate implement request in `POST /api/requests` before the gate runs (design D1, D2), with `existing` and `replaceable` in the 409 body; verify in `test/server/requests-api.test.ts` the queued, taken, running, terminal-sent and other-change cases, and that no gate skip is recorded
- [x] 1.3 Accept `replace` in the request body (design D3), and verify tests for a replacement, a request that started in between, a wrong id, and a new request stopped by the gate
- [x] 1.4 Let `cancelRequest` and the cancel endpoint accept a taken request, and verify in `test/stargaze/requests.test.ts` that a later `wait --done` for it reports it is not taken

## 2. Dashboard

- [x] 2.1 Confirm the refusal's wording with the developer, then show it for the change page's Implement and the Next step, with the replacement button only when offered; verify a web test for queued, running and started in between
- [x] 2.2 Show Cancel on taken requests, with the note that it does not stop the agent, and verify in `web/src/components/requests.test.tsx`
- [x] 2.3 Describe the rule and the replacement in `docs/actions.md`, and verify `test/docs.test.ts` passes

## 3. Check

- [x] 3.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass

## Workflow follow-up

- Apply after `hold-queued-requests` is archived.
- Archive this change before applying `add-agent-lanes`.
