# Design

## Context

See proposal.md - Why. This builds on two changes that are archived first:

- `add-request-models`: a default model for writing specs, and lanes matched by model.
- `add-task-delegation`: the `paused` state with a reason, Continue, reading the tasks from disk when a turn ends, and requests bound to a lane.

What exists today: the end of a turn marks any request sent to a lane `done` (`completeSessionRequests` in `src/stargaze/dispatch.ts`). A turn can be stopped without ending the session. `openspec-apply-change` already tells the agent to pause on a design issue, and `openspec-explore` to discuss without writing code.

## Goals / Non-Goals

**Goals:**
- Reuse the existing workflows, forms and states: a discussion is an explore request, writing the decision is a revise request.
- The plan files are the only thing that carries a decision from one model to the other.

**Non-Goals:**
- Recognising from the agent's text whether it asked a design question. Any implement request with tasks left pauses, and the user decides what it needs.
- Agents that talk to each other, or a discussion that starts by itself.
- Preventing the coding model from deciding alone. D6 covers what a project can do.
- Terminal sessions and `stargaze request wait`: Stargaze does not see their turns.

## Decisions

### D1. Every implement request in a lane can pause
The end-of-turn check of `add-task-delegation` D3 also runs for requests without a delegation, for the tasks up to their section. The reasons are the same (`unfinished`, `stopped`, `failed`, `restarted`, `unclear`), and so is Continue, which queues the same request again with its model.
Consequence: a request that leaves a task open, for example a manual check, now stays paused until the user continues, cancels or replaces it. Until then it counts as the change's implement request. Alternative: pause only when the last message looks like a question. Rejected: it depends on wording and language, and a missed question looks like finished work.

### D2. The agent's last message is saved with the pause
`pauseMessage`, beside `pause` so that older files and older code keep working, holds the last assistant message of the turn, cut at the length a request may have. The conversation lives only in memory, so without it the question is lost when the session or the server stops.

### D3. Discuss is the question form, filled in
"Discuss" opens the existing `RequestForm` for explore, with `pauseMessage` as its text and the planning default as its model. The user sees and edits exactly what is sent, so no hidden tokens and no new form. The request file records the discussion on the paused request: `discussion: { request, lane, session }`, completed when the explore request is sent to a lane. `session` is when that lane's session started: it tells one conversation from another, and unlike the agent's session id it is known before the first reply.
Alternative: one click that sends the message at once. Rejected: the user often knows something to add, and would pay for a long message they did not choose.

### D4. From a popup, one server action stops and sends
`POST /api/requests` accepts `discusses: <id>`. When that request's turn is still running with an open question, the server stops the turn, waits for its end so that the request is paused, and only then creates the discussion. In the other order the discussion would wait for the change folder. A stopped agent keeps its conversation, so nothing it did is lost.

### D5. The decision is written in the conversation it came from
"Write the decision into the plan" creates a revise request bound to `discussion.lane`, with the lane binding of `add-task-delegation` D5. Its text starts as "Write what we decided into the plan. Write no code." and can be edited. When the lane's current session is another one, the agent no longer knows the discussion: the form then starts empty, asks for the decision, and the request goes by model.
Alternative: ask the user to type it in the conversation. That still works, but such a message is not checked against other requests, and Continue would not wait for it.

### D6. How the coding model knows when to stop
Stargaze adds no instruction to an implement request: `openspec-apply-change` already says to pause on design issues. A project that wants it stricter can add a line under `operations.apply.guidance` in `openspec/config.yaml`, which OpenSpec gives the agent. `docs/actions.md` gives the line to copy; Stargaze does not write it.

### D7. Continue compares the plan with the one at the pause
When the request pauses, the hashes of the plan files are saved with it, taken with every task box emptied, so that ticking a task is no change. Approvals hash the files as they are, so an approval turns "changed since approved" with the first ticked task; the gate alone therefore cannot tell whether the plan really changed. On Continue, a difference means: check the implement gate (`passGate`, with "Continue anyway"), then add one line to the message: "The plan changed since you stopped: read it again first." The line is needed because the coding agent still has the old plan in its conversation.
This narrows `add-task-delegation` D8, where Continue never checks the gate: its reason, that the user approved the same plan, no longer holds. It applies to delegated requests too.

### D8. The look is confirmed first
`harness-ui-plan.md` does not cover this. Starting point: the paused request shows the agent's message, shortened with "Show all", and up to four actions in the order of the work: Discuss, Write the decision into the plan, Continue, Cancel. The step that comes next is the primary button. Notices names the paused request. Semantic tokens and existing components only.

## Risks / Trade-offs

- [The coding model decides alone] → D6. The user still sees the diff and can revise.
- [The planning model reads the plan and code again] → The cost of a question in that lane. The user starts it, and can answer the coding model directly instead.
- [Either lane stops after 60 idle minutes during a long discussion] → The paused request is on disk. Continue offers to start the lane; a new conversation reads the current plan anyway. A lost discussion is handled by D5.
- [The code already written no longer fits the decision] → Writing the decision may add or untick tasks. The coding model works from the tasks as they are when it continues.
- [Two pauses at once in two changes] → Each paused request has its own discussion.
- [Web JS budget: 75 KB, 71.4 KB used before `add-task-delegation`] → The form is reused. Task 3.1 measures it; a raise needs the developer's approval.

## Migration Plan

New fields are optional. Implement requests already finished stay `done`. Rollback: older code ignores the new fields and treats a paused request as `add-task-delegation` does.
