## Why

The dashboard runs one agent session per project, and requests are delivered to it one at a time. A user who wants several things done in parallel has to wait for each to finish, and when several requests are queued, nothing says which one is running, which one is blocked, or why. Two requests for the same change can also be queued and both run, as happened with duplicate implement requests on `add-session-tool-allow` and `add-token-usage`.

Parallel work is useful when the tasks are independent. Read-only work (asking a question, validating, planning) can run beside a code change without risk. Code changes need care: two agents editing the same file, or the same change, would overwrite each other.

## What Changes

- **Agent lanes:** the user defines one or more lanes, each an installed agent with a model (for example Claude Code with Opus, or OpenCode with a configured provider). The default is one lane, which is today's behavior. Each lane runs one request at a time.
- **One code-writing lane at a time by default:** a request that writes code (implement, and any request that edits project files) starts only when no other code-writing request is running. Read-only requests (explore, validate, revise of a plan, propose) may run in parallel in other lanes.
- **Path reservations:** before a request starts, the dispatcher checks the files and change folder it will touch against the requests already running. A request that would touch the same file or the same change folder waits.
- **One implement request per change at a time:** an implement request for a change that already has an implement request queued or running is refused with a message naming the existing request. The user can cancel the old one and send a new one.
- **Visible waiting reasons:** each queued request shows why it is waiting: no lane free, a conflict with a named running request on a named path, or no agent connected.
- **No worktrees:** this change does not create git worktrees or branches. Parallel code changes need a later decision (harness-plan.md, change 8).
- **BREAKING:** the dashboard no longer has a single session per project. Each lane has its own session, and "Start session" starts one lane. Existing single-session projects keep working as one lane.

## Capabilities

### New Capabilities

- `agent-lanes`: how the user defines lanes, how queued requests are assigned to a free lane, path reservations, the one-implement-per-change rule, and the waiting reason shown for each request.

### Modified Capabilities

- `agent-session`: one session per lane instead of one per project; starting and stopping a session applies to one lane.
- `agent-requests`: requests are delivered to a free lane first; queued requests show their waiting reason; duplicate implement requests for a change are refused.
- `agent-choice`: the choice of agent becomes a choice of agent and model for each lane, from the agents installed and logged in.

## Impact

- Server: `src/server/server.ts` (one `session` variable today), `src/stargaze/dispatch.ts` (delivery to one target), and the request files under `openspec/.stargaze/requests/`.
- Web: the session panel, the session button in the top bar, the Home page's latest agent actions, and the request list.
- Files: lanes are stored in `openspec/.stargaze/lanes.yaml`, the same folder as the other Stargaze settings, because the server's dispatcher needs them when a request arrives. The request files gain a `lane` field and a `paths` field.
- No new runtime dependency. Lanes run the same agent programs, so no token use changes for idle lanes.
