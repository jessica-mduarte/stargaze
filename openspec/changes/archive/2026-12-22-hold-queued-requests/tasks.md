# Tasks

## 1. Hold requests in the queue

- [x] 1.1 Add `free` to `AgentSession` and `SessionTarget` (state `ready`, empty outbox), and verify in `test/stargaze/session.test.ts` that it is false while starting, busy, waiting for an answer, or with a typed message waiting
- [x] 1.2 Change `deliverNow` in `src/stargaze/dispatch.ts` to send one request to a free session, and to hold the queue while a session runs but is not free; update the "two requests" test in `test/stargaze/dispatch.test.ts` and add one showing a held request is not sent to a connected terminal session
- [x] 1.3 Call `deliver()` in `src/server/server.ts` when the session becomes ready, and verify in `test/server/session-api.test.ts`: two requests run in order, a typed message goes first, a queued request can be cancelled during a turn, and a queued request survives a stop and a failed start

## 2. Waiting reason

- [x] 2.1 Add the waiting reason to `GET /api/requests` (design D3), and verify in `test/server/requests-api.test.ts` each row of the reason table, and that a finished request has none
- [x] 2.2 Send the `requests` refresh when the session's state changes, and verify in `test/server/session-api.test.ts` that an event arrives when a turn starts and ends
- [x] 2.3 Confirm with the developer the wording and position of the reason line, then show it in `web/src/components/requests.tsx` and hide "Send now" while the agent is busy; verify in `web/src/components/requests.test.tsx`
- [x] 2.4 Update the request list and busy-agent text in `docs/actions.md`, and verify `test/docs.test.ts` passes

## 3. Check

- [x] 3.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, then in a real dashboard session on a copy of this repo send two requests and a typed message, and confirm the order, the reasons and a cancel during the first turn

## Workflow follow-up

- Archive this change before applying `refuse-duplicate-implement`, `add-agent-lanes` or `add-work-order`.
