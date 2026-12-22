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

### D3. Models are asked for when the user is about to choose
That is, when "Add lane" or the conversation of a stopped lane is opened, never at dashboard startup. Finding installed agents still starts no process. A list learned from a running session can be reused while the server runs.
The aim is a list that is there before a lane's first session, because the model is the main choice (D5). Task 1.1 checks this for each agent.

### D4. A model that is no longer offered is not replaced silently
The saved name is passed to the agent as it is. If the agent refuses it, the session ends with the agent's message, as for any other refusal, and the user picks another. Claude Code refuses only at the first message (D7): its message is then shown in the conversation and the session stays open. Recognising that error to end the session was rejected by the developer on 2026-12-22, because it would depend on the agent's error format.

### D5. One list, by model
Requested by the developer on 2026-12-22: the user thinks in models, not agents. One select replaces the agent select beside "Start session" and in "Add lane". One installed agent: its models only, without its name. Several: a group per agent, each starting with that agent's default. An agent whose models are unknown has only its default. The lane list shows the chosen model. The setup page keeps the agent choice, because it decides where skills are installed. Alternative considered: an agent select and a model select side by side, rejected as two steps for one decision.
The list is the searchable popup of the Work order's "Add dependency", as the developer asked on 2026-12-22 after seeing a plain select: shorter, with a search field. Both now use one component, `web/src/components/search-picker.tsx`. All models the agent reports are listed, older ones included.
The web JS grew to 70.5 KB, so the developer approved raising its budget from 70 to 71 KB on 2026-12-22.

### D6. The model is remembered where the agent is
Without `lanes.yaml` the browser remembers the model with the agent and sends both with "Start session"; adding a second lane saves the first lane's model in the file with its agent. Choosing a model alone therefore writes no file.

### D7. Findings of task 1.1 (2026-12-22)

| Agent | Lists its models | Before a first session | Given a model | Source |
| --- | --- | --- | --- | --- |
| Claude Code | `models` in the answer to `initialize`: `value`, `displayName`; the entry `default` is the agent's default | Yes, with a process of its own (about 1.2 s, no message sent) | `--model <value>` | Installed program, 2.1.355 |
| Codex | `model/list`, in pages: `model`, `displayName` | Yes, with a process of its own | `model` in `thread/start` | Published source, `codex-rs/app-server-protocol/schema/typescript/v2` |
| OpenCode | The option of category `model` in `configOptions` of `session/new`; values `provider/model` | Only if it offers `session/options`, which its documentation does not say | `session/set_config_option` | opencode.ai/docs/acp and the ACP v1 schema |
| Cursor | Not confirmed: no usable documentation found. Treated as any ACP agent | As OpenCode | As OpenCode | ACP v1 schema, `schema/v1/schema.json` |

- **Approved by the developer on 2026-12-22:** starting an agent for a moment to ask for its list, when "Add lane" or a stopped lane is opened. The list is kept until the dashboard stops. An ACP agent without `session/options` is not given a session just to list models, because that would leave an empty session behind: its models are known after its first session.
- Codex, OpenCode and Cursor are not installed here, so they are tested with fake agents only.
- Claude Code accepts any `--model` at start and refuses an unknown one only at the first message.

## Risks / Trade-offs

- [An agent lists models only from inside a session] → Until then only its default is offered (D7).
- [An agent changes its option or method] → The driver tests pin what was found in 1.1, and the default model keeps working.

## Migration Plan

`lanes.yaml` files without `model` mean the agent's default. Rollback: older code ignores the field.
