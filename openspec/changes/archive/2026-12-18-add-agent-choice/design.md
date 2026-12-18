# Design

## Context

`src/stargaze/session.ts` (`AgentSession`, about 630 lines) runs one `claude -p --input-format stream-json --output-format stream-json --permission-prompt-tool stdio` process. It owns three kinds of work:
- the session lifecycle: states, the transcript of entries, the queue of messages typed during a turn, idle stop, stop and kill, and the stderr tail;
- the Claude Code protocol: parsing stream-json lines and answering `control_request` prompts;
- the summaries of tool calls (`tool-summary.ts`).

The server finds `claude` with `findClaudeCli` (`openspec-cli.ts`, built on `findCommand`). Setup runs `INIT_ARGS = ['init', '--tools', 'claude', '--scope', 'project', '--no-animation']`. The web shows one **Start session** button. The connection status shows the `connect` line.

The other three agents speak JSON-RPC 2.0, one message per line, over stdin and stdout:
- **ACP** (Agent Client Protocol), spoken natively by `cursor-agent acp` and `opencode acp`. The client sends `initialize`, `session/new {cwd, mcpServers: []}` and `session/prompt {sessionId, prompt: [{type: 'text', text}]}`. It receives `session/update` notifications (agent message chunks, tool calls and their updates, the plan) and answers `session/request_permission` with one of the agent's options (`allow_once`, `allow_always`, `reject_once`, `reject_always`). `session/cancel` stops a turn. The prompt's response carries the `stopReason`.
- **Codex app-server** (`codex app-server`). The client sends `initialize` and then the `initialized` notification, `thread/start {cwd}` and `turn/start {threadId, input: [{type: 'text', text}]}`. It receives item and turn notifications, and answers approval requests for commands and file changes with `accept`, `acceptForSession`, `decline` or `cancel`. `turn/interrupt` stops a turn. Its messages omit the `jsonrpc` field.

The user can only test Claude Code with a real account (decided 2026-12-18). The other three are built from their published protocol documents and tested with fake agents.

## Goals / Non-Goals

**Goals:**
- One session core for every agent, so stop, idle stop, the queue, the transcript, delivered requests and the panel behave the same.
- No new dependency, no adapter for the user to install, and no configuration file.
- The Claude Code path keeps its current behavior and tests.

**Non-Goals:**
- `stargaze connect` for agents other than Claude Code: none of them has an inbox other programs can write to.
- Choosing the model, mode or settings of an agent. Each agent uses its own configuration.
- Cost or usage per agent. The cost line leaves the panel in `add-visual-design`, and a /usage view comes later.
- Agents beyond the four. ACP makes more of them cheap to add later, but each needs its own test.
- Logging in from the dashboard: the user logs in once in a terminal, as with Claude Code today.

## Decisions

### D1. A session core and one driver per protocol

`AgentSession` keeps the lifecycle and the transcript, and delegates the protocol to a driver. The interface:

```ts
interface AgentDriver {
  args: string[];                      // after the program, e.g. ['acp'] or ['app-server']
  open(io: DriverIO): void;            // handshake; calls io.ready(info) or io.fail(message)
  line(text: string): void;            // one stdout line
  send(text: string): void;            // one user message, unchanged
  answer(promptId: string, answer: PromptAnswer): void;
  interrupt(): void;
}
```

`DriverIO` is how the driver reports to the core:
- `add` and `update` for entries;
- `turnEnded(outcome, error?)`;
- `ready({ sessionId, version })`;
- `fail(message)`;
- `write(json)`.

There are three drivers: `claude.ts` (the current code moved, unchanged in behavior), `acp.ts` (Cursor and OpenCode) and `codex.ts`. The entry types stay as they are, so the web panel does not change for the conversation itself. `claudeVersion` in the snapshot becomes `agentVersion`, and the snapshot gains `agent: AgentId`.

Alternative considered: one class per agent copying the lifecycle. Rejected, because it would mean four copies of the stop, idle and queue logic.

### D2. The agent list and detection

`src/stargaze/agents.ts` holds `AGENTS: Record<AgentId, AgentSpec>`, with `AgentId = 'claude' | 'cursor' | 'opencode' | 'codex'`. Each spec has:
- `name`, the product name shown in the picker;
- `command`, a `CommandSpec`: `claude` with `@anthropic-ai/claude-code` and `~/.local/bin`; `cursor-agent` with `~/.local/bin`; `opencode` with `opencode-ai` and `~/.opencode/bin`; `codex` with `@openai/codex`;
- `protocol: 'claude' | 'acp' | 'codex'` and the driver arguments;
- `openspecTool`, the `--tools` value: `claude`, `cursor`, `opencode` or `codex`;
- `install`, one line for the "not found" message, with the product's install page.

`GET /api/agents` returns `{ agents: [{ id, name, installed }] }` by calling `findCommand` for each agent: four file lookups, no process. Detection runs on request and is not cached, so installing an agent while the dashboard runs only needs a page refresh. `findClaudeCli` stays as a thin wrapper for the existing tests.

### D3. The choice lives in the browser

The page keeps the choice in `localStorage` under `stargaze.agent:<project folder>`, and sends it as `{ agent }` on `POST /api/session/start` and `POST /api/setup/init`. The server checks it against `AGENTS`, returning 400 for an unknown id and 503 with the `install` line when the program is missing.

Without a body, the server keeps today's behavior and uses Claude Code. That keeps old pages and the end-to-end scripts working.

Alternative considered: `openspec/.stargaze/agent.json`. Rejected for two reasons: it would put one developer's choice in a shared repository, and in setup mode there is no `openspec/` folder to write it in.

### D4. Setup for the chosen agent

`initArgs(tool)` replaces the `INIT_ARGS` constant: `['init', '--tools', tool, '--scope', 'project', '--no-animation']`. The setup page shows the same picker above the confirm button. Its text says where the skills go:
- Claude Code: `.claude/skills/` (and `.agents/skills/`);
- Cursor, OpenCode and Codex: `.agents/skills/`.

The paths were checked in task 1.1 against OpenSpec 2.3.0 (see Findings). The onboarding request text does not change: it names the skill `openspec-propose`, which every agent finds by that name.

### D5. ACP driver

- **Start:** `initialize { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } }`, then `session/new { cwd: root, mcpServers: [] }`.
  - The client offers no file system and no terminal, so the agent uses its own tools, the same ones it uses in a terminal. Stargaze never writes project files for the agent.
  - An `auth_required` error, or any error from `session/new`, ends the session with the agent's message and "Log in once in a terminal, then start the session again."
- **Messages:** `session/prompt` with one text block. While a prompt is pending, the core queues messages, as it does today.
- **Entries:**
  - `agent_message_chunk` updates are joined into one assistant entry per message.
  - `tool_call` becomes one tool line from its `title`.
  - `tool_call_update` with status `failed` marks that line as an error.
  - `plan`, thought chunks and `available_commands_update` are not shown: the panel shows what the agent says and does, not its reasoning.
- **Permissions:** `session/request_permission` becomes a prompt entry with the tool call's title and its `rawInput` as input.
  - **Allow** picks the first `allow_once` option and **Deny** the first `reject_once`.
  - An `allow_always` option becomes one suggestion: "Allow, and always allow this (the agent decides where this is kept)". ACP does not say whether the rule is for the session or saved.
  - A `reject_always` option is not offered. Deny is enough, and it is one less button.
- **Interrupt and end:** **Stop** sends the `session/cancel` notification and answers open permission requests with `{ outcome: 'cancelled' }`. The `session/prompt` response ends the turn: `end_turn` means done, `cancelled` stopped, and anything else an error with its reason.
- **Version:** the agent's version comes from `agentInfo.version` in the `initialize` response, when the agent sends it.

### D6. Codex driver

- **Start:** `initialize { clientInfo: { name: 'stargaze', version } }`, the `initialized` notification, then `thread/start { cwd: root }`. Codex's own `approvalPolicy` and `sandbox` settings are left as the user configured them.
  - An error, or an `account` state saying the user is not logged in, ends the session with Codex's message and "Log in once with `codex login`."
- **Messages:** `turn/start { threadId, input: [{ type: 'text', text }] }`.
- **Entries:**
  - Agent message deltas become one assistant entry per item.
  - `item/started` for a command execution, file change or MCP tool call becomes a tool line ("Ran …", "Edited …").
  - `item/completed` with a failed status marks the line as an error.
  - Reasoning items are not shown.
- **Permissions:** the command and file-change approval requests become prompt entries. **Allow** is `accept` and **Deny** is `decline`. `acceptForSession` becomes the suggestion "Allow, and allow it for the rest of this session".
- **Interrupt and end:** **Stop** sends `turn/interrupt`, and open approvals are answered with `cancel`. `turn/completed` ends the turn, with status `completed`, `interrupted` or `failed`.
- **Shapes:** exact method and field names come from `codex app-server generate-json-schema`. Task 1.2 records them in this design from the published schema, with the Codex version, because the user has no Codex account to run it.

### D7. Questions only where the protocol has them

`AskUserQuestion` stays in the Claude driver. ACP and the Codex app-server have no multiple-choice question. Such agents ask in their reply, and the user answers with a message. The panel needs no change for this.

### D8. Naming and the connection status

All dashboard text keeps saying "the agent". Product names appear only in the picker and in the "not found" messages, which name the program to install (the rule from 2026-12-18, now in the `agent-choice` spec).

The connection status shows the `connect` line only when the chosen agent is Claude Code. For the other agents, the status offers **Start session** and says requests stay queued until a session runs. `stargaze request wait` is still documented for any agent.

### D9. Fake agents and tests

`test/stargaze/fake-acp.mjs` and `test/stargaze/fake-codex.mjs` are small Node scripts that read JSON-RPC lines and play a script chosen by an environment variable:
- a turn with text and a tool call;
- a permission request;
- a cancelled turn;
- an auth error;
- an unexpected exit.

The driver tests spawn them through the real core, the same way `session.test.ts` uses its fake Claude script. The server and web tests use the fakes through `GET /api/agents` with a fixture PATH. No real Cursor, OpenCode or Codex is run in CI. The Claude Code path keeps its current tests unchanged, and runs once more for real at the end (task 6.3).

### D10. Windows

All four programs are found with `findCommand`, which already runs npm `.cmd` shims through Node without a shell. `cursor-agent` and `opencode` install standalone executables on Windows, which `findCommand` finds as `.exe` files. Task 1.1 confirms the Windows install folders from each product's install script and adds any that are missing to `extraDirs`. CI runs the fake agents on both Ubuntu and Windows.

## Findings (tasks 1.1 and 1.2, 2026-12-18)

### Programs and setup (1.1)

| Agent | Program and arguments | npm package | Other folders searched | `--tools` |
| --- | --- | --- | --- | --- |
| Claude Code | `claude` (stream-json args) | `@anthropic-ai/claude-code` | `~/.local/bin` | `claude` |
| Cursor | `cursor-agent acp` | none | `~/.local/bin`; on Windows `%LOCALAPPDATA%\cursor-agent` | `cursor` |
| OpenCode | `opencode acp` | `opencode-ai` | `~/.opencode/bin` | `opencode` |
| Codex | `codex app-server` | `@openai/codex` | none | `codex` |

- Cursor's command is also installed as `agent`, a name other tools use too, so Stargaze looks only for `cursor-agent`. `acp` is a hidden subcommand of the Cursor CLI.
- Cursor's native Windows installer (PowerShell) puts a `.cmd` launcher in `%LOCALAPPDATA%\cursor-agent`, not an npm package. The only exact folder found is a forum report, not an official page.
  - A `.cmd` cannot be spawned without a shell. For this one program, Stargaze runs it through `cmd.exe /d /s /c` with the quoted path and the fixed argument `acp`. No user text is ever on that command line.
  - This Windows path is not verified on a real install.
- OpenCode's npm package on Windows puts a `.cmd` shim on the PATH whose package `bin` is a Node script. `findCommand` already runs that script with Node.
- OpenSpec 2.3.0 with `--scope project`, checked by running `openspec init --tools <id>` in empty folders:
  - `claude` writes the skills to `.claude/skills/` and `.agents/skills/`;
  - `cursor`, `opencode` and `codex` write them to `.agents/skills/` only.
  - D4's per-agent folders are corrected to this: the setup text says `.agents/skills/` for those three.

### Protocol messages (1.2)

**ACP, protocol version 1** (agentclientprotocol.com, `/protocol/v1/`, read 2026-12-18; the pages carry no date):
- Framing: JSON-RPC 2.0, one JSON object per line, with the `jsonrpc: "2.0"` field.
- `initialize { protocolVersion: 1, clientCapabilities: { fs: { readTextFile, writeTextFile }, terminal }, clientInfo: { name, version } }`. The result has `protocolVersion`, `agentCapabilities`, `agentInfo { name, version }` and `authMethods`.
- `session/new { cwd, mcpServers: [] }` returns `{ sessionId }`. It fails with error code `-32000` (auth required) when the user must log in.
- `session/prompt { sessionId, prompt: [{ type: "text", text }] }` returns `{ stopReason }`, one of `end_turn`, `max_tokens`, `max_turn_requests`, `refusal` or `cancelled`.
- `session/update { sessionId, update }`, with `update.sessionUpdate` one of:
  - `agent_message_chunk { content, messageId? }`;
  - `agent_thought_chunk`;
  - `tool_call { toolCallId, title, kind?, status?, rawInput?, locations? }`;
  - `tool_call_update { toolCallId, status?, title?, … }`, where `status` is `pending`, `in_progress`, `completed` or `failed`;
  - `plan`, `available_commands_update`, `current_mode_update`, `usage_update` and others, which Stargaze ignores.
- `session/request_permission { sessionId, toolCall, options: [{ optionId, name, kind }] }`, where `kind` is `allow_once`, `allow_always`, `reject_once` or `reject_always`. The answer is `{ outcome: { outcome: "selected", optionId } }` or `{ outcome: { outcome: "cancelled" } }`, and every pending request MUST be answered `cancelled` after a cancel.
- `session/cancel { sessionId }` is a notification. The pending prompt then ends with `cancelled`.

**Codex app-server** (learn.chatgpt.com/docs/app-server, redirected from developers.openai.com, read 2026-12-18; the page carries no version):
- Framing: JSONL, with no `jsonrpc` field.
- `initialize { clientInfo: { name, title, version } }`, then the notification `initialized {}`.
- `thread/start { cwd }` returns `{ thread: { id } }`. Codex's own approval and sandbox settings apply when they are not given.
- `turn/start { threadId, input: [{ type: "text", text }] }` returns `{ turn: { id, status: "inProgress" } }`.
- `turn/interrupt { threadId, turnId }`.
- `turn/completed { threadId, turn: { status, error? } }`, with `status` one of `completed`, `interrupted` or `failed`, and `error.message`.
- `item/started` and `item/completed { threadId, turnId, item }`, where `item.type` is one of:
  - `agentMessage { text }`;
  - `commandExecution { command, status }`, with `status` `inProgress`, `completed`, `failed` or `declined`;
  - `fileChange { changes: [{ path, kind }], status }`;
  - `mcpToolCall { server, tool, status }`;
  - `reasoning`, which is not shown.
- `item/agentMessage/delta { itemId, delta }`. The field name `delta` comes from a summary of the page, not its text. The driver also takes the full text from `item/completed`, so a wrong name only loses streaming.
- Requests from Codex:
  - `item/commandExecution/requestApproval { itemId, threadId, turnId, command?, cwd?, reason? }`;
  - `item/fileChange/requestApproval { itemId, threadId, turnId, reason? }`;
  - both are answered `{ decision }`, one of `accept`, `acceptForSession`, `decline` or `cancel`.
- `account/read {}` returns `{ account, requiresOpenaiAuth }`, with `account` null when the user is not logged in. Stargaze calls it after `initialize` to end the session with a clear message instead of failing on the first turn.
- Not verified, because no Codex is installed here: the exact `initialize` result fields, and the approval payloads beyond those listed. The driver reads only the fields above and ignores the rest.

## End to end (task 6.3, 2026-12-18)

With the real OpenSpec CLI and Claude Code 2.1.352, in an empty folder, through the API calls the page makes:
- `POST /api/setup/init { agent: "claude" }` ran `openspec init --tools claude`. The skills were created in `.claude/skills/` and `.agents/skills/`.
- `POST /api/session/start { agent: "claude" }` gave a ready session with `agent: "claude"` and the version reported. A request to create `hello.txt` asked to write it, was allowed, and ended as done (about 0.13 USD, as Claude Code reported it). Stop left the session stopped.
- Found and fixed during the run: `GET /api/agents` was refused in setup mode, so the setup page's picker had no list. It is now served in setup mode, with a test.
- Cursor, OpenCode and Codex are not installed on this machine: the list showed them as not installed. They remain tested with the fake agents only.



- **[Risk] Protocol drift in agents the user cannot test:** the shapes come from documents, not from a run.
  - **Mitigation:** the drivers ignore unknown messages and fields, and an unexpected error ends the session with the agent's own message instead of hanging.
  - The README says Cursor, OpenCode and Codex are tested against their published protocols only.
  - A real run is a follow-up task for whoever has an account.
- **[Risk] Cursor's and OpenCode's ACP may need the client's file system or terminal:** some ACP agents call `fs/*` or `terminal/*` on the client.
  - **Mitigation:** Stargaze declares neither capability, which the protocol requires agents to respect.
  - A call to them anyway gets a JSON-RPC error, "not supported by Stargaze", shown as a tool error.
- **[Trade-off] "Always allow" in ACP is vague:** the label says the agent decides where the rule is kept, instead of guessing.
- **[Trade-off] The choice is per browser:** a second browser starts with no choice, unless only one agent is installed. Accepted, since no file is written.
- **[Risk] Splitting `session.ts` could change Claude Code behavior.**
  - **Mitigation:** the existing session tests run unchanged against the moved driver before any new driver is added (task 2.2).
