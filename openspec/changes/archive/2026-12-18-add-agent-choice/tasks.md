## 1. Protocol shapes

- [x] 1.1 Confirm each agent's program name, npm package and install folders on Windows and Linux, and the `--tools` value and skills folder of each in the installed `openspec init --help` and OpenSpec's supported-tools reference; record them in design.md (D2, D4, D10)
- [x] 1.2 Record the ACP messages used (initialize, session/new, session/prompt, session/update kinds, session/request_permission, session/cancel) from the ACP specification, and the Codex app-server messages (initialize, thread/start, turn/start, item and turn notifications, approval requests, turn/interrupt) from its published JSON schema, with versions, in design.md (D5, D6)

## 2. Session core and drivers

- [x] 2.1 Add `src/stargaze/agents.ts`: `AgentId`, `AGENTS` (name, command, protocol, args, openspecTool, install line), `findAgent` and `installedAgents` on `findCommand`; keep `findClaudeCli` as a wrapper; unit tests with fixture PATH folders on both platforms
- [x] 2.2 Split `AgentSession` into the core and an `AgentDriver` interface; move the Claude Code protocol to `drivers/claude.ts` unchanged; rename the snapshot's `claudeVersion` to `agentVersion` and add `agent`; the existing session tests pass unchanged apart from that rename
- [x] 2.3 Add `test/stargaze/fake-acp.mjs` with scripted runs (turn with text and a tool call, permission request, cancelled turn, auth error, unexpected exit)
- [x] 2.4 Add `drivers/acp.ts` (D5): handshake with no fs or terminal capability, prompts, entries from session/update, permissions with allow_once, reject_once and the allow_always suggestion, cancel, stop reasons, auth and other errors, a JSON-RPC error for unsupported client methods; tests against the fake
- [x] 2.5 Add `test/stargaze/fake-codex.mjs` with the same scripted runs in the Codex app-server protocol
- [x] 2.6 Add `drivers/codex.ts` (D6): handshake, thread and turns, entries from item notifications, approvals with accept, decline and the acceptForSession suggestion, interrupt, turn status, login and other errors; tests against the fake

## 3. Server

- [x] 3.1 `GET /api/agents` returning each agent's id, name and installed state, looked up on every request; API test
- [x] 3.2 `POST /api/session/start` accepts `{ agent }`: 400 for an unknown id, 503 with the agent's install line when its program is missing, Claude Code when no body is given; the server-wide session keeps its agent until it stops; API tests with the fakes
- [x] 3.3 `POST /api/setup/init` accepts `{ agent }` and runs `openspec init --tools <openspecTool> --scope project --no-animation` (`initArgs`); API test with a fake CLI that records its arguments

## 4. Web

- [x] 4.1 Agent picker beside "Start session": installed agents from `/api/agents`, choice kept in localStorage per project folder, chosen already when only one is installed, locked while a session runs, "No supported agent was found" naming the four programs when none is; theme tokens only; tests
- [x] 4.2 The same picker on the setup page, with the skills folder of the chosen agent in the confirm text; tests
- [x] 4.3 Connection status: the `connect` line only when Claude Code is chosen; tests for both cases
- [x] 4.4 Prompt labels for ACP and Codex suggestions; questions panel unchanged; the session panel shows no product name except in "not found" errors; tests
- [x] 4.5 Check the web bundle stays within the 57 KB budget; if not, stop and ask the user for a new figure

## 5. Docs and plan

- [x] 5.1 README: supported agents (Claude Code tested end to end; Cursor, OpenCode and Codex against their published protocols), the picker, `connect` for Claude Code only
- [x] 5.2 `docs/actions.md` and `docs/guidance.md`: the dashboard session for each agent, setup for the chosen agent, the protocols, and what is tested how
- [x] 5.3 Add add-agent-choice to the v1 order in `openspec/config.yaml` before add-visual-design, and the agent picker to add-visual-design's inventory

## 6. Verification

- [x] 6.1 lint, typecheck, `npm test`, `openspec validate --all --strict`, docs tests and `npm run size` pass
- [x] 6.2 CI passes on Ubuntu and Windows, with the fake agents on both
- [x] 6.3 End to end with the real Claude Code through the picker: start a session with Claude Code chosen, send a request, allow a prompt, stop; set up an empty folder with Claude Code chosen; record the result in design.md
