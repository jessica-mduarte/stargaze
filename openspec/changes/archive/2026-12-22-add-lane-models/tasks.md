# Tasks

## 1. How each agent handles models

- [x] 1.1 For Claude Code, Cursor, OpenCode and Codex, find how the program lists its models, whether it can before a lane's first session, and how a session is given one, from the installed program or its published documentation or source; record each answer and its source in design.md, and get the developer's approval for any that needs a process of its own

## 2. Server

- [x] 2.1 Add the optional `model` to `src/core/lanes.ts`, cleared when the agent changes without a model, and accept a model in "Start session" and the lane endpoints, with the first lane's model saved when a second is added (design D6); verify a unit test for a file with and without it, and a server test for each endpoint
- [x] 2.2 Pass the lane's model to each agent that supports it, and nothing when none is chosen; verify in `test/stargaze/agent-drivers.test.ts` one test per supported agent, and that arguments are unchanged without a model
- [x] 2.3 Add an endpoint that returns the models each installed agent offers, or that they are unknown, and verify a server test for both and that nothing is started when the dashboard opens

## 3. Dashboard

- [x] 3.1 Confirm the model list's look with the developer, then use it instead of the agent select beside "Start session" and in "Add lane" (design D5), remember the choice in the browser while no lanes are defined, and show the model in the lane list; verify web tests for one agent, several agents grouped, unknown models, the default first, the remembered choice, and no change while the session runs
- [x] 3.2 Describe the model choice in `docs/actions.md`, and verify `test/docs.test.ts` passes

## 4. Check

- [x] 4.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, then start a real session with a chosen model and confirm the agent reports that model

## Workflow follow-up

- Apply after `add-agent-lanes` is archived.
