## Context

See proposal.md - Why. Today the server keeps one `AgentSession` in a `session` variable (`src/server/server.ts`), and `deliverQueued` (`src/stargaze/dispatch.ts`) sends every queued request to that one session, in order. Requests are JSON files under `openspec/.stargaze/requests/` (`src/stargaze/requests.ts`). The agent choice is stored in the browser today, but the dispatcher runs on the server, so it cannot read browser storage.

The spec deltas in this change are the contract: see specs/agent-lanes, specs/agent-session, specs/agent-requests and specs/agent-choice.

## Goals / Non-Goals

**Goals**
- Several sessions run at once, one per lane, each with its own agent and model.
- No two code-writing requests run at once; read-only requests run beside them.
- A request knows what it touches, and waits when that clashes with a running request.
- Every waiting request says why it waits.

**Non-Goals**
- Git worktrees, branches or merges per lane (harness-plan.md, change 8).
- Complexity-based assignment of tasks to lanes.
- Any change to how an agent reads its context, or to what Stargaze writes to project files.

## Decisions

### D1. Lanes are saved in `openspec/.stargaze/lanes.yaml`
The dispatcher runs in the server and needs the lane list when a request arrives. Browser storage would make the server blind to lanes. The file sits in `openspec/.stargaze/`, which Stargaze already owns (see `openspec/.stargaze/gates.yaml`). Alternative considered: `~/.stargaze/`, rejected because lanes are per project, like gates.

### D2. One session per lane, kept in a map
`session` becomes `lanes: Map<laneId, AgentSession>`. Each `AgentSession` stays as it is; only the owner changes. The `AgentSession` constructor already takes a `command`, so a lane's model is added to the command the lane builds (for example `--model` for Claude Code). Alternative considered: one session that multiplexes several agents. Rejected: each agent has its own conversation state and permission prompts, so a shared session would mix them.

### D3. Reservations are by scope, not by exact file list
An implement request does not know which files it will edit until the agent runs, so a file list cannot be known up front. Each request gets a scope instead:
- **Change scope** (`openspec/changes/<id>/`): explore, revise, propose and verify about that change. Read-only with respect to code.
- **Project code scope**: implement, and other requests that may edit code. Exclusive: no other project-code request runs, whatever its change.

Two change-scope requests on the same change conflict; two on different changes do not. Read-only requests may run beside a project-code request, because they never write code. The scope is stored in the request file as a `scope` field, so the waiting reason can name it.

Alternative considered: per-file reservations from tasks.md. Rejected for now: tasks.md does not list every file an implement will touch, so the reservation would be wrong in the cases that matter.

### D4. Duplicate check at creation and at dispatch
`createRequest` refuses an implement request for a change that has a queued or running implement request (HTTP 409, naming the existing id). When the existing request is queued, the 409 body carries a `replaceable: true` flag, and the dashboard shows "Cancel the queued request and send this one". That button sends a cancel for the queued id and then the new request, in that order; if the cancel fails because the request started in between, the dashboard shows the refusal again and creates nothing. A running request never gets the flag. The dispatcher repeats the duplicate check before starting, so a duplicate that slipped in from a terminal session is not run twice.

### D5. Dispatch order and waiting reasons
The dispatcher walks queued requests oldest first. For each, it finds a free lane that accepts the request's kind of work, then checks the scope rule (D3). If either fails, the request stays queued and gets a waiting reason: `no-lane`, `code-running` (naming the request), `scope-conflict` (naming the request and the change folder), or `no-agent`. The reason is written into the request file so the dashboard can show it without recomputing it.

### D6. Delivery to a lane keeps the existing message format
A request sent to a lane uses the same first line and user text as today (`src/stargaze/dispatch.ts`, `requestMessage`). The only change is which session receives it.

### D7. Keeping the way to worktrees open
The exclusive project-code scope (D3) is the only rule that would change if worktrees are added later. The `scope` field is the seam: a later change can give each code lane its own worktree and relax the exclusivity for those lanes, without changing the request format, the lane file or the waiting reasons. This change adds nothing for worktrees and creates no branches.

## Risks / Trade-offs

- [Read-only requests see code mid-edit] → They run beside a code-writing request and may read half-finished files. Mitigation: the request list says a code change is running, so the user can wait for it.
- [A model flag differs per agent] → Claude Code, OpenCode, Codex and Cursor name models differently. Mitigation: the lane picker offers only models the agent's own program lists; if none is known, the lane uses the agent's default model.
- [More lanes, more tokens] → Each busy lane spends tokens. Mitigation: one lane is the default, and an idle lane uses no tokens (already true of today's session).
- [Scope too coarse] → Every code change waits for the previous one, so parallel code still needs worktrees. Mitigation: this is the stated boundary; change 8 covers it.

## Migration Plan

- Existing projects have no `lanes.yaml`. Without it the project has one lane, the agent and model last chosen in the browser, so nothing changes for them until they add a lane.
- Request files gain optional `lane` and `scope` fields. Old files without them are read as project-code requests, the safe default, so an old queued implement still runs one at a time.
- Rollback: delete `lanes.yaml`; the server then runs one lane again.

## Open Questions

- Which model names each agent's program accepts (Claude Code, OpenCode, Codex, Cursor). This is needed before the lane picker can list models, but it can be answered when the picker is built, without changing the specs.
