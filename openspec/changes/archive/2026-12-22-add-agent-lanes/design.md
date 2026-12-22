# Design

## Context

See proposal.md - Why. After `hold-queued-requests`, requests wait in their files, `deliverNow` sends one to a free session, and the waiting reason is computed when the list is read. After `refuse-duplicate-implement`, a second implement request for a change is refused at creation. The server still keeps one `AgentSession` in a `session` variable. The agent choice is stored in the browser, where the server cannot read it.

The spec deltas in this change are the contract: see specs/agent-lanes, specs/agent-session, specs/agent-requests and specs/agent-choice.

## Goals / Non-Goals

**Goals**
- Several sessions run at once, one per lane, each with its own agent.
- One rule decides what may run together, and the same rule gives the waiting reason.

**Non-Goals**
- Git worktrees, branches or merges per lane (harness-plan.md, change 8).
- A model per lane (`add-lane-models`).
- Assigning requests to lanes by kind, complexity or agent.
- Checking typed messages. The user types them into a lane directly and is responsible for what they ask.
- Any change to how an agent reads its context, or to what Stargaze sends to it.

## Decisions

### D1. Lanes are saved in `openspec/.stargaze/lanes.yaml`
The server needs the lane list when a request arrives, and the file sits beside `gates.yaml`. It holds an id and an agent per lane. Without the file the project has one lane, whose agent is the browser's remembered choice, sent with "Start session" as today. The file is written when the user adds a second lane; from then on it is the only source, and the browser's choice is not used. Alternative considered: `~/.stargaze/`, rejected because lanes are per project, like gates.

A lane can be removed only while its session is stopped, and the last lane cannot be removed.

### D2. One session per lane, kept in a map
`session` becomes a map from lane id to `AgentSession`. Each `AgentSession` stays as it is; only the owner changes. Usage recording, request completion, idle stop and shutdown are wired per session. Alternative considered: one session that multiplexes several agents. Rejected: each agent has its own conversation and permission prompts.

### D3. Reservations are by scope, not by file
An implement request does not know which files it will edit, and tasks.md does not list them all, so per-file reservations would be wrong in the cases that matter. Each request reserves a scope, derived from its kind and change:

| Kind | Reserves |
| --- | --- |
| explore, revise, verify | Its change folder; nothing when it has no change |
| propose | Nothing: its change does not exist yet |
| implement, other | The project code, and its change folder when it has a change |
| archive, onboard | Everything |

Two requests conflict when both reserve the project code, both reserve the same change folder, or either reserves everything. Implement reserves its change folder because it edits tasks.md and logs there, so a revise of the same change must not run beside it.

The scope is written to the request file at creation and derived from the kind for older files.

### D4. Dispatch walks the queue in order
For each queued request, from the first: it starts when a lane is free and it conflicts neither with a running request nor with a request ahead of it in the queue. Checking the requests ahead has two effects: a revise sent after an implement of the same change stays after it, and an archive waiting for everything to finish is not overtaken forever.

"Running" means each lane's current request, plus `taken` requests. Any free lane will do; the first in the list is used, and its id is written to the request's `lane` field. With no lane session running, delivery to a terminal session or `wait` stays as it is.

### D5. Waiting reasons extend the computed ones
The rule in D4 returns what blocked the request, and `GET /api/requests` shows it. This keeps the reasons computed, as in `hold-queued-requests` D3:

| Reason | Names |
| --- | --- |
| `no-lane` | The requests the lanes are working on |
| `code-running` | The request that reserves the project code |
| `scope-conflict` | The request, and the change folder or "the whole project" |
| `no-agent` | Nothing |

With one lane, `no-lane` reads as the existing "agent is busy" reason. A conflict is reported before a missing lane, because starting another lane would not help.

### D6. Session endpoints and events name the lane
The endpoints become `/api/session/:lane/...`, behind the same guard, and `GET /api/lanes` returns the lanes with their session state. Session events carry the lane id. The dashboard is the only client and ships with the server, so the old paths are removed.

### D7. Keeping the way to worktrees open
The exclusive project-code reservation (D3) is the only rule that would change if worktrees are added later. A later change can relax it for lanes with their own worktree, without changing the request files or the lane file.

### D8. Edge cases settled while building the server
- A `lanes.yaml` that cannot be used gives the one default lane and names the problem. Adding, changing or removing a lane is then refused, because writing would lose what the file holds.
- A lane removed from the file by hand stays listed until its session stops, so no agent runs unseen.
- The scope is saved as a list, for example `[code, change:add-login]` or `[project]`.
- Queued requests are looked at again whenever one could start: a turn or a session ends, a request is cancelled or moved, or another process finishes one. Only lanes are served this way. A terminal session still gets a request only when the user sends one.
- A session that is stopping takes no request, so none is lost with it.

### D9. Lane layout, confirmed with the developer on 2026-12-22
Chosen from prototype screenshots:
- **Conversation:** a small window floating at the bottom right, instead of the docked panel (layout C). The page no longer narrows. On a phone it fills the screen.
- **Lanes:** a strip at the window's left shows each lane's number and state. It opens into a list with each lane's agent, state and request, and the browser remembers whether it is open. No tabs.
- **Adding, changing, removing:** "Add lane" under the lanes; the agent picker and "Remove lane" at the foot of a stopped lane.
- **Top bar:** one button, as before. It shows the most urgent lane's state and opens that lane. The others are in the strip.
- **Notices on Home,** between Groups and the latest agent actions. The upper part is the recommended next action, the lower part names each lane that waits for the user. The recommendation takes the first change in the user's work order and its normal next step in the OpenSpec cycle. It passes over a change with a queued or running request, and one ready to implement that waits for another change.

The window covers part of Notices and the latest agent actions while it is open. Accepted: it is opened to answer, then closed.

### D10. The conversation window can be resized
Requested by the developer on 2026-12-22, after trying the window. It stays anchored at the bottom right, so the handles are its top edge, its left edge and the corner between them. Today's size is the default and today's width the minimum. The saved width is the conversation's, not the whole window's, so opening the lanes list does not squeeze the messages. The size is kept in the browser beside the other panel settings and limited to the page each time it is applied. Pointer events and a few lines of our own, no dependency. Alternative considered: CSS `resize`, rejected because its handle sits at the bottom right, the corner that does not move, and it has no keyboard support. Look chosen by the developer from screenshots on 2026-12-22: a small grip of two diagonal lines always shown in the corner, and edges that take the accent color under the mouse. The grip is the one keyboard stop, for all four arrow keys.

### D11. Only installed agents are listed
Requested by the developer on 2026-12-22. The "Add lane" form listed missing agents as "(not installed)"; it now follows the picker beside "Start session": installed agents only, and no choice when there is one. The server still refuses an agent that is not found, for one removed after the page loaded. "Installed" is all Stargaze can know without starting the agent; one that is not logged in says so when its session starts. Choosing the model comes with `add-lane-models`.

## Risks / Trade-offs

- [Read-only requests see code mid-edit] → They may read half-finished files. The request list shows that a code change is running, so the user can wait.
- [Read-only is a convention] → Stargaze does not stop an agent from editing code during an explore request. The agent's own permission prompts still apply; `add-phase-permissions` covers enforcement.
- [A request sent to a terminal session is invisible to the rule] → Stargaze does not know when it finishes. It applies only to requests sent before a lane was started.
- [`stargaze request wait` takes requests in queue order, without the rule] → It is a separate process and cannot see what the lanes work on, so it can take a code change while a lane runs one. The other way around is covered: a request it took holds back the lanes.
- [Requests about one change can land in different lanes] → Each lane has its own conversation, so an agent may read the change's files again. One lane is the default, and `add-change-sessions` deals with conversations per change.
- [More lanes, more memory and tokens] → Each running lane is one agent process, started only by the user and stopped when idle.
- [Every code change waits for the previous one] → This is the stated boundary; change 8 covers it.
- [Web JS budget: about 0.8 KB left of 70 KB, and resizing adds code] → Measured in task 4.6; going over needs the developer's approval first.

## Migration Plan

- Projects have no `lanes.yaml`, so they have one lane and nothing changes until the user adds another.
- Old request files without `scope` get it from their kind.
- Rollback: delete `lanes.yaml`; the project has one lane again.
