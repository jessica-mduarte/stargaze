# Design

## Context

See proposal.md - Why. What the design builds on, after `add-lane-models` and `add-request-models`:

- A request is one JSON file with a state, an order and what it reserves (`src/stargaze/requests.ts`). An implement request reserves the project code and its change folder.
- `schedule()` (`src/stargaze/schedule.ts`) is the one rule for what starts and why the rest waits. It gives a request the first free lane or, when the request has a model, the first free one that runs that model.
- A session's turn ends with `done`, `stopped` or `error` and carries the request id (`src/stargaze/session.ts`). `completeSessionRequests` then marks the request done.
- `src/core/tasks.ts` parses tasks with number, section, nesting and done. Numbers and headings may be missing or repeated.
- A lane has one agent and one model, fixed while its session runs. Choosing a lane is therefore choosing the model.

## Goals / Non-Goals

**Goals:**
- One place decides what the next part is, from the tasks file and the user's choices, with no stored plan of parts to keep in step.
- Requests without a delegation take the same path as today.

**Non-Goals:**
- Two parts at the same time, even in different sections: two agents writing the same code overwrite each other.
- Suggesting or choosing a lane for a task.
- Checkpoints, checks, a card after each part and auto-continue after a failure: `add-stepwise-apply`.
- Delegating to a terminal session or a `wait` agent.
- Remembering assignments for the next change.

## Decisions

### D1. One request that returns to the queue between parts
A delegated request goes `queued` → `sent` → `queued` … → `done`, keeping its id and order. Cancel, replace, reorder, the duplicate check, waiting reasons and surviving a server restart then work as they do today. Its order keeps it ahead of anything sent later.
Alternative: one request per part, created up front. Rejected: it breaks "one implement request per change", fills the list, and leaves parts to clean up when one fails.

### D2. Store the user's choices, not the parts
`options.delegate = { lane, sections: { <heading>: <lane> }, tasks: { <number>: <lane> } }`. A pure function in a new `src/stargaze/delegation.ts` takes the tasks and this object and returns the next part. It runs at each step, so edits to `tasks.md` need no reconciling: a new task falls to its section or the change, a removed one disappears, and work done early is skipped.
Alternative: a stored list of parts with an index. Rejected: it goes stale on the first edit.
Trade-off: a renumbered task loses its own lane and gets its section's.

### D3. The part being worked on is recorded when it is sent
`part = { lane, tasks }` is written with `markSent`, before the message goes out. When the turn ends, the tasks file is read again from disk (not from the reader's cached model, which may lag): outcome `done` and every task of the part ticked or gone → back to `queued`, or `done` when nothing is left; anything else → `paused`. This must be written before the dispatcher runs for the same event.
At server start, a delegated request still `sent` becomes `paused`, because the session that had it ended with the server. Such a request is also not deleted by the pruning of finished ones.

### D4. `paused` is a state, not a flag on `queued`
Everything that reads `queued` (the dispatcher, `wait`, moving) then ignores a paused request without a new condition. A paused request has a short `pause` reason: `unfinished`, `stopped`, `failed`, `restarted` or `unclear`. The last one covers a tasks file that cannot be read, or whose next task has neither a unique number nor a section with a unique heading because it was edited meanwhile: sending a vague message or skipping the task would be a guess (approved 2026-12-22). Continue sets it to `queued`; if nothing is left, to `done`.
The agent's question at the end of a turn is a common cause. The user answers in the lane's conversation and presses Continue, and D2 finds the right part.

### D5. The scheduler gets a lane per request
The queue entries passed to `schedule()` carry an optional `lane`, from D2. The lane takes the place of the request's model, which a delegated request does not have: the default for writing code is not filled in. A bound request takes that lane if it is free; otherwise it waits with `lane-busy`, `lane-stopped` or `lane-missing`. Conflicts are checked first, as now. A bound request that waits still holds its place for what it conflicts with, so another implement request does not overtake it; the reason shown says which lane to start, and the user can move or cancel it.
`waitingReasons` gives a delegated request a lane reason also when only a terminal session is connected, and `wait-agent` while a `wait` process serves the queue. The terminal delivery loop and `wait` skip delegated requests.

### D6. The message names tasks, not their text
`Use openspec-apply-change on change add-login; do only section 2. Server, then stop.` or `… do only tasks 2.1, 2.2, then stop.` A section is named when the part has all of its unfinished tasks, otherwise the top-level task numbers. The agent reads the plan itself, as today, so nothing is sent twice.
Only a lane whose part starts gets a message, so a lane with nothing delegated never reads the plan. Stargaze controls what it sends, not which files an agent opens: `openspec-apply-change` reads only the plan of the change it is given, and task 4.2 confirms it in real conversations.

### D7. Lanes are referenced by id
Changing a lane's agent or model between parts applies to the parts not sent, and the request shows the lane's current agent and model. Removing a lane that has unfinished delegated tasks is refused. A lane deleted by hand from `lanes.yaml` gives `lane-missing`.

### D8. The plan approval gate runs once
It runs when the request is created, as for any implement request. Continue and later parts do not ask again: the user approved the same plan.

### D9. The look is confirmed first
The Implement form's delegation part is new and not covered by `harness-ui-plan.md`. Task 3.1 makes a prototype and screenshots for the developer. Starting point: a choice between "One agent for everything" and "Choose who does what"; the second shows a compact list of unfinished sections, each with a lane select, that opens to its tasks. Sections and tasks not changed show the lane they inherit. Semantic tokens and the existing select only.
Approved 2026-12-22, with one addition: a paused request says which kind of pause it is. "Problem found" (`failed`, `unclear`) is red with a warning sign: something must be fixed. "Needs revision" (`unfinished`, `stopped`, `restarted`) is orange with a speech bubble: work is left for the user to look at.

## Risks / Trade-offs

- [The agent does more than its part] → The message says stop; work already ticked is skipped, not repeated. Stargaze does not undo it.
- [The agent ticks a task it did not finish] → Stargaze trusts the ticks, as it does today. Checks come with `add-verify-checks`.
- [Many small parts cost more tokens] → Neighbouring tasks with the same lane are sent together, and the form states the number of parts and the cost before sending.
- [A lane stops after 60 idle minutes while another works on a long part] → The request says that lane is stopped and offers to start it. Its new conversation reads the plan again.
- [`stargaze request wait` ignores the conflict rule, a known gap of `add-agent-lanes`] → Unchanged, but it can no longer take delegated work.
- [Web JS budget: 0.8 KB left] → The developer approved raising it as far as this change needs (2026-12-22). The prototype measures the size, and the new limit is set close to it. Lighter alternative: sections only, rejected because the developer wants both.

## Migration Plan

New fields are optional, and files without them behave as before. Rollback: older code would send a queued delegated request as a normal implement request and ignore a paused one; cancel unfinished delegated requests before going back.
