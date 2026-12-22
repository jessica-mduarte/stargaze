# Proposal

## Why

Two implement requests for the same change can be queued, and both run. This happened on `add-session-tool-allow` and `add-token-usage`: the second run spends tokens on work that is already done.

## What Changes

- **One implement request per change:** a new implement request is refused while another one for that change is queued or running. The refusal names the existing request.
- **Replace a queued one:** when the existing request has not started, the refusal offers "Cancel the queued request and send this one". A running request is never replaced.
- **Cancel a taken request:** a request taken by `stargaze request wait` can be cancelled in the request list, so an agent that is gone cannot block a change forever.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-requests`: duplicate implement requests are refused, with a replacement offer; a taken request can be cancelled.

## Impact

- Server: `POST /api/requests` in `src/server/server.ts`, `src/server/requests.ts`, and `cancelRequest` in `src/stargaze/requests.ts`.
- Web: the implement actions on the change page and in the Next step, and the Cancel button in the request list.
- Request files keep their format.
- Lightweight: no new dependency, asset, process or background work.
- Other changes: depends on `hold-queued-requests`, because until then a request sent to a running session never stays queued and could not be replaced. `add-agent-lanes` extends the running check to every lane.
