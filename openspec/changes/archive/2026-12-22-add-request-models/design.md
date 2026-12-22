# Design

## Context

See proposal.md - Why. What this builds on:

- `schedule()` (`src/stargaze/schedule.ts`) is the one rule for what starts, in which lane, and why the rest waits. It gives a request the first free lane.
- After `add-lane-models`, a lane has an agent and an optional model, a session keeps both while it runs, and one list offers the models grouped by agent.
- Project settings follow `gates.yaml`: a small file read on each use, an endpoint, a watcher scope, and a section on the Project page.
- Requests are created from the forms and from several buttons without one (next step, archive, health and validate fixes, guided setup).

## Goals / Non-Goals

**Goals:**
- One place decides which model a request gets, so forms and buttons agree.
- Projects without defaults behave exactly as today.

**Non-Goals:**
- A default for reviewing. It is one more key and one more row later (D1).
- Defaults for explore, verify, archive, other and onboard requests.
- Changing the model of a running session, or starting and adding lanes automatically.
- Different models for the tasks of one change: `add-task-delegation`.
- Handing a design decision from the coding model to the planning model with one click: `add-design-handoff`. By hand it works through Revise and then Implement, because the decision is in the plan files.

## Decisions

### D1. Settings by type of work, in `models.yaml`
`planning: { agent, model }` for propose and revise, `coding: { agent, model }` for implement. A missing key means any free lane; a missing `model` means that agent's default. Named by type of work, not by request kind, because that is how the user thinks of it, and `reviewing` can be added without changing the file's shape. Unknown keys are kept when the file is written, so an older Stargaze does not drop them.
Shared with the team, like `gates.yaml` and `lanes.yaml`. Alternative: the browser. Rejected: requests are created and scheduled on the server, and buttons without a form need the default too.

### D2. The server fills in the default at creation
`POST /api/requests` accepts `model`: absent means the default for its kind, `null` means any free lane, and `{ agent, model? }` is a choice. The result is written to the request file, so later changes to the defaults do not touch it. Buttons without a form send nothing and get the default. Request files without the field mean any free lane.
Alternative: look up the default when the request starts. Rejected: a queued request would change model under the user.

### D3. A match is the same agent and the same chosen model
The scheduler gets each lane's agent and model from its running session, not from the lane file, and each queued request's model. "Agent's default" matches only a lane started with the default. Stargaze does not guess that the default happens to be Opus: the agent's own settings decide that and can change.

### D4. Same scheduler, one more condition
Conflicts are checked first, as now. Then a request with a model takes the first free lane that matches, and one without takes the first free lane. Among free lanes, a request without a model prefers one that no queued request with a model is waiting for, so a question does not take the only Sonnet lane from an implement request behind it.
New reason: `{ reason: 'model', agent, model?, running, requests }`. `running` says whether a lane runs the model at all, because a lane that is starting or on a typed message also names no request, and "Start <model>" must not be offered for it. With no lane and no terminal session, a request with a model gives this reason instead of `no-agent`. A request that waits for a model holds its place only against requests it conflicts with, as today.

### D5. "Start <model>" is one server action
`POST /api/requests/:id/start-lane` finds a stopped lane with that agent and model, or adds one, and starts it. On the server because it is two steps that must not leave a lane behind when the agent is missing, and two tabs must not add two lanes. In a project without a lanes file whose lane is stopped, it starts that lane with the model and writes no file. The dispatcher then sends the request as for any session that becomes ready.
Alternative: let the user add the lane by hand. Rejected: with new defaults, the first Implement would always wait for a lane the user has to set up first.

### D6. Terminal sessions and `wait` stay as they are
Stargaze cannot see or set their model. Holding requests back would stop a teammate who works from a terminal as soon as someone sets a default. The form says that this agent uses its own model.

### D7. Look
Approved by the developer on 2026-12-22 from the screenshots, provided that the version of each model is shown. The lists have it already: agents report names such as "Opus 5.6". The request list may be shown before any model list was loaded, so the server saves the name with the request (`modelName`) when it is sent. When it does not know the names yet, it asks that agent for its list then, once, without tokens. Alternatives: load the lists when requests are shown, rejected because opening the dashboard starts no agent (`add-lane-models` D3); save the name in `models.yaml`, rejected because `opus` can mean a newer version after an update, or on a teammate's computer.
The Project page gets a "Models" section between Gates and the work order, in the style of Gates: two rows, "Writes the specs" (New change, Revise) and "Writes the code" (Implement), each with the model list from `add-lane-models` and "Any free lane" first. In the forms, the same list sits beside Send, labelled "Model". The request list shows the model as muted text. Semantic tokens only. `harness-ui-plan.md` does not cover this, so task 3.1 confirms it with the developer from screenshots.

## Risks / Trade-offs

- [One lane and two defaults: the second type of work waits] → The request says why and offers "Start <model>".
- [More lanes, more processes, and the coding model reads the plan again] → The user starts each lane, and idle ones stop after an hour. The plan is read from its files, as in any new session.
- [A saved model is no longer offered by the agent] → The Project page still shows its name. Its session ends with the agent's message, as `add-lane-models` D4 decides, and the request stays queued.
- [Teammates have different agents or models] → Clicking "Start" names the missing agent, and the choice per request is always there.
- [Web JS budget] → Measured in task 3.1: 71.1 KB, and 71.4 KB when finished. The developer raised the budget from 71 to 75 KB on 2026-12-22, to be used sparingly. Lighter alternative: defaults on the Project page only, without the choice in the forms; the developer asked for both.

## Migration Plan

Nothing to migrate: without `models.yaml` and without `model` in request files, everything works as before. Rollback: older code ignores both, and queued requests then start in any free lane.
