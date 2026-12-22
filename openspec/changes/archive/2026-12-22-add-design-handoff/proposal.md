# Proposal

## Why

With one model writing the specs and another the code, the coding model sometimes meets a structural decision the plan does not make. The user wants to make that decision with the stronger planning model. Today they can, but by hand: copy the question, send a Revise, approve, send Implement again. And when an implement request ends with work left, it simply shows as done.

## What Changes

- **Implement pauses instead of ending early:** an implement request in a dashboard lane whose turn ends with tasks left shows as **Paused**, with the agent's last message and the tasks left. This is what `add-task-delegation` does for delegated requests, now for every one.
- **Discuss:** a paused request offers **Discuss**, which opens a question form about the change with the agent's message filled in and the model that writes the specs chosen. The user can edit both. It starts a normal conversation in which no code is written.
- **Discuss from a question popup:** when the coding agent asks in a popup, the popup offers the same. Sending the discussion stops that turn, so the request pauses.
- **Write the decision into the plan:** when the user is ready, one button asks the same agent, in the same conversation, to put what was decided into the plan files.
- **Continue with the new plan:** the paused request continues with the coding model. When the plan changed, it needs approval first, as Implement does, and the agent is told to read the plan again.
- Every step is the user's click. Agents never message each other.

## Capabilities

### New Capabilities

- `design-handoff`: taking a decision from a paused implementation to a discussion with another model, writing it into the plan, and continuing.

### Modified Capabilities

- `agent-requests`: an implement request that ends with tasks left is paused, not done, and a paused one can be replaced.

## Impact

- Server: `src/stargaze/requests.ts` (the agent's message, the discussion), `src/stargaze/dispatch.ts` (pausing any implement request in a lane), `src/stargaze/schedule.ts` (a revise request bound to a lane), `src/stargaze/inbox.ts` (one line when the plan changed), `src/stargaze/reviews.ts` (whether the plan changed since the pause), `src/server/requests.ts` and `src/server/server.ts`.
- Web: the request list, `RequestForm`, the question popup and Notices.
- Files: request files gain optional fields; older ones keep working. The decision itself lives only in the plan files.
- Tokens: a discussion costs what a question about the change costs, plus the agent's message. Continuing after a plan change adds one short line. Nothing is sent without a click.
- Lightweight: no new dependency, asset, network call or background work. The web JS is at 71.4 KB of its 75 KB budget before `add-task-delegation`, which adds to it as well.
- Other changes: depends on `add-request-models` (the planning model) and `add-task-delegation` (the paused state, Continue, and requests bound to a lane), both archived first. The later `add-stepwise-apply` can offer Discuss on its step cards.
