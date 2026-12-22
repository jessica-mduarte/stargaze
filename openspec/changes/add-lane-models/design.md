# Design

## Context

See proposal.md - Why. After `add-agent-lanes`, `lanes.yaml` holds an id and an agent per lane. Each agent has its own program arguments (`src/stargaze/agents.ts`) and one of three protocols: Claude Code's stream, ACP (Cursor, OpenCode) and the Codex app server. No driver passes a model today.

## Goals / Non-Goals

**Goals:**
- The model is optional everywhere: no model means the agent decides, as today.
- What differs per agent stays in the agent table and the drivers.

**Non-Goals:**
- Changing the model of a running session.
- Choosing a model automatically by task or request kind.
- Showing prices or comparing models.

## Decisions

### D1. The agent's own program is the source of model names
Stargaze offers only names the installed agent reports. Alternative considered: a list inside Stargaze. Rejected: it goes out of date with each model release, and Stargaze makes no network calls to refresh it.

### D2. Find out how each agent does it before building
Task 1.1 records, for each of the four agents, how it lists its models and how a session is told which one to use. An agent with no usable way to do either gets no model choice. This is the change's main unknown, and the specs hold for any answer.

### D3. Models are asked for when the user opens the picker
Never at dashboard startup. Finding installed agents still starts no process. A list learned from a running session can be reused while the server runs.

### D4. A model that is no longer offered is not replaced silently
The saved name is passed to the agent as it is. If the agent refuses it, the session ends with the agent's message, as for any other refusal, and the user picks another.

## Risks / Trade-offs

- [An agent lists models only from inside a session] → Offer the choice once a session has run in the lane; it applies from the next start.
- [An agent changes its option or method] → The driver tests pin what was found in 1.1, and the default model keeps working.

## Migration Plan

`lanes.yaml` files without `model` mean the agent's default. Rollback: older code ignores the field.

## Open Questions

- How each program lists and accepts models. Answered by task 1.1, without changing the specs.
