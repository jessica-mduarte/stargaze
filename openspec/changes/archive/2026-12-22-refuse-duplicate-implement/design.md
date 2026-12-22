# Design

## Context

See proposal.md - Why. `POST /api/requests` is the only place that creates requests. It runs the implement gate (`passGate`), which may record a "Continue anyway", then `createRequest`. Refusals already carry extra fields through `HttpError.details`, and the page reads them from `PostError.body`.

A request sent to a terminal session stays `sent`: Stargaze never learns that it finished.

## Goals / Non-Goals

**Goals:**
- Refuse a duplicate before anything is written.
- Replace a queued request in one step, with no moment where both or neither exist because of a failed second call.

**Non-Goals:**
- Refusing duplicates of other kinds.
- Tracking when a terminal session finishes a request.
- Stopping an agent that is running a request.

## Decisions

### D1. What counts as an existing implement request
For the same change, any of:
- `queued`
- `taken`
- the request the dashboard session is working on now

A `sent` request alone does not count. One sent to a terminal session never becomes `done`, so counting it would block the change for good. The session exposes its current request id, which also covers a session that ended mid-turn: its request stays `sent` but no longer blocks.

### D2. The check runs at creation, before the gate
The order is: parse, duplicate check, gate, cancel the replaced request, create. A refused duplicate therefore records no gate skip, and a request stopped by the gate leaves the queued one in place. The check and the creation run in one synchronous step, so two tabs cannot both pass.

Alternative considered: repeating the check when a request is dispatched. Rejected: the server is the only creator of requests, so there is nothing for it to catch.

### D3. Replacement is one call
The refusal is HTTP 409 with `existing: <id>` and `replaceable: true` when that request is `queued`. The page sends the same body again with `replace: <id>`. The server replaces only when that id is still the queued implement request for this change; if it started in between, the server answers with the refusal again, now without `replaceable`.

Alternative considered: the page cancels, then creates. Rejected: a failure between the two calls would lose the queued request.

### D4. A taken request can be cancelled
`cancelRequest` accepts `taken` as well as `queued`. Cancelling only stops tracking: the agent is not told. If it later runs `wait --done <id>`, it gets the existing "not taken" answer. Without this, a `taken` request whose agent is gone would block implement for its change.

### D5. The refusal appears where the gate notice does
It uses the same place, tokens and button styles as the implement gate notice. When both apply, the server refuses the duplicate first; a page that already knows the plan is not approved shows its gate notice before it sends anything.

Wording (developer's choice, 2026-12-22): "Request #6 to implement add-login is already queued." or "… is already with the agent.", sent by the server and shown as it is. A taken request's row says "Cancel does not stop the agent." The web size limit was raised to 70 KB for this and the next changes (developer, 2026-12-22).

## Risks / Trade-offs

- [A duplicate can still reach a terminal session] → Only when the first was already sent there. Blocking for good would be worse; the request list still shows the first one as sent.
- [The user cancels a taken request whose agent still works] → The list says cancelling does not stop the agent.
- [Two sections of the same change cannot both be queued] → The refusal names the existing request; the user replaces it with one that covers both sections.

## Migration Plan

Duplicates already queued before the update stay queued, and the user can cancel them. Rollback is reverting the code.
