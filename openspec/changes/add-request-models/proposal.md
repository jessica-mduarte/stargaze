# Proposal

## Why

The user wants one model to write the specs and another to write the code, for example Opus and Sonnet. After `add-lane-models` each lane has a model, but a request still goes to the first free lane, so either model can get either kind of work.

## What Changes

- **Default models on the Project page:** a new "Models" section sets which model writes the specs (New change and Revise) and which writes the code (Implement). Each can be left at "Any free lane", which is how it starts and how requests work today.
- **Choice per request:** the forms for New change, Revise, Implement, Ask, Verify and Other show the model the request will use, taken from the defaults. The user can choose another model, or "Any free lane", for that request only.
- **The model is respected:** a request with a model starts only in a lane that runs that model. Until one is free it waits and says why. It never falls back to another model.
- **Start the missing model from the request:** when no running lane has the model, the waiting request offers "Start <model>", which starts a stopped lane that has it or adds one. Nothing starts without that click.
- **Later:** a default for reviewing (Verify). The settings leave room for it; this change does not add it.

## Capabilities

### New Capabilities

- `request-models`: the default model per type of work, the model chosen for one request, and what happens when no running lane has it.

### Modified Capabilities

- `agent-lanes`: a request with a model starts only in a lane with that model, not in any free lane.

## Impact

- Server: a new module for the settings file, `src/stargaze/requests.ts` (an optional `model`), `src/stargaze/schedule.ts` and `src/stargaze/dispatch.ts` (matching lanes), `src/server/requests.ts`, `src/server/lanes.ts`, `src/server/server.ts` and `src/server/watcher.ts`.
- Web: the Project page, `RequestForm`, the New change popup and the request list.
- Files: a new `openspec/.stargaze/models.yaml`, written only when the user changes a default, and shared with the team like `gates.yaml`. Request files gain an optional field; older ones keep working.
- Tokens: nothing is added to what the agent reads. With separate lanes, the coding model reads the plan from the files in its own conversation.
- Lightweight: no new dependency, asset, network call or background work. The Project page is loaded on demand, but the forms add to the main web JS, which is at 69.9 KB of its 70 KB budget before `add-lane-models`. Raising the budget needs the developer's approval, with the measured size.
- Other changes: depends on `add-lane-models` (models per lane and the model list), which is applied and archived first. `add-task-delegation` comes after this one: its choice of a lane takes the place of the model for a delegated request.
