# Tasks

## 1. How each agent handles models

- [ ] 1.1 For Claude Code, Cursor, OpenCode and Codex, find how the program lists its models and how a session is given one, from the installed program or its published documentation or source; record each answer and its source in design.md, and get the developer's approval for any that needs a process of its own

## 2. Server

- [ ] 2.1 Add the optional `model` to `src/core/lanes.ts`, cleared when the agent changes, and verify a unit test for a file with and without it
- [ ] 2.2 Pass the lane's model to each agent that supports it, and nothing when none is chosen; verify in `test/stargaze/agent-drivers.test.ts` one test per supported agent, and that arguments are unchanged without a model
- [ ] 2.3 Add an endpoint that returns the models a lane's agent offers, or that they are unknown, and verify a server test for both and that nothing is started when the dashboard opens

## 3. Dashboard

- [ ] 3.1 Confirm the model picker's look with the developer, then add it to the lane picker: "Agent's default" first, disabled while the session runs, hidden when the models are unknown; verify a web test for each
- [ ] 3.2 Describe the model choice in `docs/actions.md`, and verify `test/docs.test.ts` passes

## 4. Check

- [ ] 4.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, then start a real session with a chosen model and confirm the agent reports that model

## Workflow follow-up

- Apply after `add-agent-lanes` is archived.
