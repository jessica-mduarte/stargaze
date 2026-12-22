# Proposal

## Why

With agent lanes, each lane runs an agent with that agent's default model. A user who wants a stronger model for code and a cheaper one for questions has to change the agent's own settings, which affects every lane that uses it.

## What Changes

- **The model is what the user chooses:** "Start session" and "Add lane" offer the models of the installed agents, for example Opus or Sonnet. With one agent installed, only its models are listed; with several, one list groups the models by agent, so choosing a model also chooses its agent. "Agent's default" is always available and is what lanes use today.
- **Remembered like the agent:** the choice is kept in `openspec/.stargaze/lanes.yaml` once lanes are defined, and in the browser before that. It applies when the lane's session starts.
- **Only where the agent supports it:** when Stargaze cannot get an agent's models, only that agent's default is offered.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-choice`: a model can be chosen for each lane, from those the agent offers.

## Impact

- Server: `src/core/lanes.ts` (an optional `model`), `src/stargaze/agents.ts` and the drivers (how each agent lists and receives a model), and the lane endpoints.
- Web: the picker beside "Start session", the "Add lane" form and the lane list.
- Files: `lanes.yaml` gains an optional field; files without it keep working.
- Tokens: Stargaze sends the agent no extra text. The chosen model changes what the user's own agent spends.
- Lightweight: no new dependency, asset or background work. If listing an agent's models needs a process of its own, that cost goes to the developer for approval in task 1.1. The web JS budget is nearly used up; going over needs the developer's approval.
- Other changes: depends on `add-agent-lanes`.
