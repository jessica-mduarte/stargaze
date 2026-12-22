# Proposal

## Why

With a model chosen for each request, one agent still implements the whole request. A user who wants a strong model for the hard tasks and a cheaper one for the rest has to send each piece by hand and watch for the moment to send the next.

## What Changes

- **Choose who does what:** the Implement form gains a second way to send the work. The user picks a lane for the whole change and, where they want another, for a section or for a single task. A task's lane wins over its section's, and a section's over the change's.
- **One part at a time, in order:** Stargaze walks `tasks.md` from the top, groups neighbouring tasks that have the same lane into one part, and sends each part to its lane when the previous one is finished. Two parts never run at the same time.
- **Still one request:** the whole delegation is one implement request, with its progress shown in the request list. Cancelling or replacing it affects only the parts not started.
- **Pause instead of guessing:** when a part ends with tasks not ticked, is stopped or fails, the request pauses and says which tasks are left. The user continues or cancels it.
- **Clear waiting reasons:** a part whose lane is busy or stopped says so, and a stopped lane can be started from there.
- Without a delegation, Implement works exactly as today, with the model chosen for the request.

## Capabilities

### New Capabilities

- `task-delegation`: assigning sections and tasks of a change to lanes, and running the parts one after another.

### Modified Capabilities

- `agent-requests`: the `paused` state, waiting reasons for a request bound to a lane, `stargaze request wait` leaving delegated requests alone, and paused requests counting as the change's implement request.
- `agent-lanes`: a request can be bound to a lane, and a lane that still has delegated tasks cannot be removed.

## Impact

- Server: `src/stargaze/requests.ts` (delegation, current part, `paused`), `src/stargaze/schedule.ts` (bound lane), `src/stargaze/dispatch.ts` (sending a part, what happens when it ends), `src/stargaze/inbox.ts` (the message for a part), `src/server/requests.ts`, `src/server/lanes.ts`, `src/cli/request.ts`, and a new module that works out the next part from the tasks.
- Web: the Implement form, the request list and Notices.
- Files: request files gain optional fields and one state. Existing files keep working.
- Tokens: the message for a part names its tasks and nothing else. Each lane has its own conversation, so each lane used reads the plan and the code it needs once more; the form says so. Nothing is sent that the user did not ask for.
- Lightweight: no new dependency, asset, network call or background work; the next part is worked out when a turn ends. The web JS is at 69.2 KB of its 70 KB budget, so the budget is raised by what this change needs, as the developer approved on 2026-12-22.
- Other changes: depends on `add-lane-models` and `add-request-models`, both archived first. The later `add-stepwise-apply` keeps what is its own (checkpoints, checks, a review card after each step, auto-continue) and can reuse the parts and the paused state from here.
