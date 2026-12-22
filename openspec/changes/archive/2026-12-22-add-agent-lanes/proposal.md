# Proposal

## Why

The dashboard runs one agent session per project, so a question has to wait until a long implement request finishes. Read-only work (asking a question, verifying, planning another change) can safely run beside a code change. Code changes cannot: two agents editing the same files, or the same change, would overwrite each other.

## What Changes

- **Agent lanes:** the user defines one or more lanes, each with an installed agent and its own session. The default is one lane, which is today's behavior. Each lane runs one request at a time.
- **One code-writing request at a time:** a request that writes project code (implement, other) starts only when no other code-writing request is running. Explore, propose, revise and verify can run beside it in other lanes.
- **Reserved change folders:** two requests about the same change never run at the same time.
- **Requests that run alone:** archive and onboarding change files every other request relies on (the main specs, the project context), so nothing else runs beside them.
- **Order is kept between requests that conflict:** a request never overtakes an earlier queued one it conflicts with.
- **More waiting reasons:** no lane is free, or a conflict with a named request over the project code or a named change folder.
- **Resizable conversation window:** the user can change its width and height, and the browser remembers the size.
- **Only installed agents are offered:** an agent that is not installed is not listed, and with a single one there is nothing to choose.
- **No worktrees:** this change creates no git worktrees or branches. Parallel code changes need a later decision (harness-plan.md, change 8).
- **BREAKING:** the dashboard no longer has a single session per project. Each lane has its own, and "Start session" starts one lane. Projects without lanes keep working as one lane.

## Capabilities

### New Capabilities

- `agent-lanes`: how the user defines lanes, how queued requests are assigned to a free lane, and which requests may run at the same time.

### Modified Capabilities

- `agent-session`: one session per lane instead of one per project; starting, stopping and status apply to a lane. The conversation window can be resized.
- `agent-requests`: the waiting reason also covers busy lanes and conflicts.
- `agent-choice`: the agent is chosen for each lane, and saved in the project once lanes are defined. Only installed agents are listed.
- `progress-overview`: the home page gains Notices, with the recommended next action and the lanes that wait for the user.

## Impact

- Server: `src/server/server.ts` (one `session` variable today), `src/stargaze/dispatch.ts` (delivery to one target), the session endpoints and events, and a new `src/core/lanes.ts`.
- Web: the session panel, the session button in the top bar, the agent picker, the request list and the Home page's latest agent actions.
- Files: lanes are stored in `openspec/.stargaze/lanes.yaml`, written only through the dashboard. Request files gain optional `lane` and `scope` fields.
- Lightweight: no new dependency or asset. Each running lane is one more agent process on the user's machine, started only when the user asks. An idle lane uses no tokens. Resizing adds a little web JS, with about 0.8 KB of the 70 KB budget left; going over needs the developer's approval.
- Other changes: depends on `hold-queued-requests` (the queue and waiting reasons) and `refuse-duplicate-implement` (one implement request per change). `add-lane-models` adds a model to each lane afterwards. The `scope` field and lanes are used by the later v2 changes on sessions and parallel changes.
