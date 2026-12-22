# Design

## Context

See proposal.md - Why. `deliverNow` (`src/stargaze/dispatch.ts`) sends every queued request to a session that is `accepting`, which includes `starting`, `busy` and `waiting`. The session keeps them in its in-memory `outbox`, which is emptied when the process exits. `cancelRequest` accepts only `queued` requests, so a request in the outbox cannot be cancelled.

## Goals / Non-Goals

**Goals:**
- The request files are the only queue for requests; the session's outbox holds only typed messages.
- One function decides whether a request can start and explains why not.

**Non-Goals:**
- Several sessions, scopes or path conflicts (`add-agent-lanes`).
- Refusing duplicates (`refuse-duplicate-implement`) or reordering (`add-work-order`).
- Knowing when a terminal session finishes a request.

## Decisions

### D1. Deliver only to a free session
`SessionTarget` gains `free`: the state is `ready` and the outbox is empty. `deliverNow` sends the oldest queued request to a free session and stops. A session that is `accepting` but not free holds the queue; requests do not fall through to a connected terminal session.

Not sending during `starting` matters: if the agent refuses to open the session, the request is still queued. Alternative considered: keep the outbox and add a way to remove items from it. Rejected: that leaves two queues to keep in step, and the outbox is lost when the process exits.

### D2. The session's `ready` state triggers the next delivery
The server already subscribes to session events. On a state change to `ready` it calls the existing `deliver()`. No polling and no timer. Delivery runs after the current call stack, so typed messages already in the outbox go first, and the session is no longer free when delivery checks it.

### D3. The waiting reason is computed when read, not stored
`GET /api/requests` adds `waiting` to each queued request, from the session state and the request files:

| Reason | When |
| --- | --- |
| `agent-busy`, with the running request's id when there is one | A session is running but not free |
| `agent-busy`, with the taken request's id | No session is running and a `wait` agent has taken a request |
| `no-agent` | No session is running, no terminal session answers and no `wait` process runs |

A request that is about to be delivered has no reason. Alternative considered: writing the reason into the request file. Rejected: it would be wrong after a server stop, and each session state change would rewrite every queued file.

The server sends the existing `requests` refresh when the session's state changes, so open pages update.

### D4. "Send now" is hidden while the agent is busy
It would do nothing then. It stays for `no-agent`, where the user may have just connected a session. The reason takes the place of the asked time, in the same muted text token; the time stays as a tooltip (developer's choice, 2026-12-22). The wording is "Waits for request #5", "Waits for the agent to be free" (a typed message, or a session still starting) and "No agent connected".

## Risks / Trade-offs

- [A request waits for the whole current turn] → This is already so for the outbox; the difference is that the user now sees it and can cancel it.
- [A `taken` request whose agent is gone shows as busy] → The text names that request, so the user knows which one to look at.
- [A session that ends during a turn leaves its request `sent`] → Unchanged from today. Only requests that had not started are kept.

## Migration Plan

No file changes. Requests already marked `sent` stay as they are. Rollback is reverting the code.
