# Proposal

## Why

When a dashboard session is running, every request is handed to it at once and marked sent, even while the agent works on something else. The user cannot cancel a request that has not started, cannot tell which one is running, and loses the waiting ones when the session stops.

## What Changes

- **Requests wait in the queue:** a dashboard session receives one request at a time, only when it is ready. The others stay `queued` and can still be cancelled.
- **Waiting requests survive:** a request that has not started stays queued when the session stops, ends or the dashboard restarts.
- **Visible waiting reason:** each queued request says why it waits: the agent is busy (naming the running request, if any) or no agent is connected.
- **"Send now" only when it can help:** it is not offered while the agent is busy.
- Delivery to a connected terminal session and to `stargaze request wait` does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-session`: a running session receives one request at a time, when it is ready.
- `agent-requests`: `sent` means the agent has started on it when a dashboard session is used; queued requests show a waiting reason.

## Impact

- Server: `src/stargaze/dispatch.ts`, `src/stargaze/session.ts` (whether the session is free), `src/server/server.ts` (deliver when the session becomes ready) and `src/server/requests.ts` (the reason in `GET /api/requests`).
- Web: the request list on the Home and change pages.
- Request files keep their format.
- Lightweight: no new dependency, asset, process or timer. Delivery runs on events the session already emits.
- Other changes: `refuse-duplicate-implement`, `add-agent-lanes` and `add-work-order` depend on this one. It depends on no active change.
