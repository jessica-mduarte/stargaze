# Design

## Context

- See proposal.md (Why). The requirements are in `specs/agent-session`.
- **What this builds on** (from `add-dashboard-actions`, which is archived first):
  - request kinds, request files and states (`src/stargaze/requests.ts`)
  - the message lines per kind (`requestMessage` in `src/stargaze/inbox.ts`)
  - delivery in order (`src/stargaze/dispatch.ts`)
  - the request list and forms (`web/src/components/requests.tsx`)
  - the archive dialog
  - finding a CLI without a shell (`src/stargaze/openspec-cli.ts`)
- **What the server already has:**
  - POST guard (Origin plus session token)
  - one server-sent events stream that today carries only `changed` scope invalidations (`src/server/events.ts`)
  - Ctrl+C shutdown
- **Prototype, 2026-12-18 (Claude Code 2.1.352, Windows):**
  - Command: `claude -p --input-format stream-json --output-format stream-json --verbose --permission-prompt-tool stdio` in a project folder, with three user messages sent on stdin as `{"type":"user","message":{"role":"user","content":"..."}}`.
  - Same `session_id` on all three turns. Each turn ended with a `result` line carrying `usage` and `total_cost_usd`.
  - Cache use per turn:
    - Turn 1 wrote 10,963 tokens and read 18,039.
    - Turn 2 wrote 3,063, because the user's MCP connectors finished loading between turns (30 → 55 tools).
    - Turn 3 wrote only 36.
  - A `Write` raised `{"type":"control_request","request_id":…,"request":{"subtype":"can_use_tool","tool_name":"Write","input":{…},"permission_suggestions":[{"type":"setMode","mode":"acceptEdits",…}]}}`.
  - Answering `{"type":"control_response","response":{"subtype":"success","request_id":…,"response":{"behavior":"allow","updatedInput":<input>}}}` let the write happen.
- **Spike, task 1.2 (2026-12-18, Claude Code 2.1.352, Windows, Team account):** every shape below was verified against the real `claude.exe`. All control messages use `{"type":"control_request","request_id":<id>,"request":{"subtype":…}}` and `{"type":"control_response","response":{"subtype":"success","request_id":<id>,"response":{…}}}`.
  - **Deny:** `{"behavior":"deny","message":"…"}`. The agent gets a tool error with that text and continues the turn.
  - **Allow with a suggestion:** `{"behavior":"allow","updatedInput":<input>,"updatedPermissions":<the permission_suggestions array>}`. Claude Code then emits `{"type":"system","subtype":"status","permissionMode":"acceptEdits"}`, and the next `Write` ran without a prompt.
  - **AskUserQuestion:** arrives as `can_use_tool` with `tool_name: "AskUserQuestion"`, `requires_user_interaction: true` and `input.questions[]`, each with `question`, `header`, `options[{label, description}]` and `multiSelect`. The answer `{"behavior":"allow","updatedInput":{…input,"answers":{"<question text>":"<label or typed text>"}}}` reached the agent as "Your questions have been answered: …".
  - **Interrupt:** a `control_request` with `subtype: "interrupt"` is answered at once (`success`). The running tool is stopped, and the turn ends with a `result` of subtype `error_during_execution`. The next message works in the same session, so no `--resume` fallback is needed.
  - **Start-up:** a `control_request` with `subtype: "initialize"` is answered in about 0.4 s. The answer includes `claude_code_version`, `current_permission_mode`, `models`, `commands` and `account`. `system/init` comes only after the first user message.
  - **MCP readiness:** a `control_request` with `subtype: "mcp_status"` returns `mcpServers[{name, status}]`, with the statuses `pending`, `connected` and `needs-auth`. Sending the first message only once no server is `pending` (about 2 s here) avoided the turn-2 cache rewrite: turn 2 wrote 15 tokens, against 3,063 without waiting.
  - **Not logged in** (`CLAUDE_CONFIG_DIR` set to an empty folder): `system/init` arrives, then `result` with `is_error: true` and `result: "Not logged in · Please run /login"`, then the process exits with code 1. Nothing is printed on stderr.
  - **Other lines to ignore or use:**
    - Ignored: `rate_limit_event`, `system/thinking_tokens`, `system/task_started`, `system/task_notification`, `tool_progress`.
    - Used: `system/status`, for the permission mode.
  - **Shell tool:** in a headless session on this machine the agent's shell tool is `PowerShell`, not `Bash`. Read-only commands such as `echo hi` ran without a prompt, because the user's own permission rules apply.
- **The executable:** on this machine Claude Code is the native `claude.exe` in `~/.local/bin`. An npm install gives a `.cmd` shim on Windows and a script on Linux.
- **Budgets:** web JavaScript is at 47.3 of 50 KB gzip. Runtime dependencies are chokidar, open and yaml.

- **End to end, task 7.1 (2026-12-18, Claude Code 2.1.352, Windows, through the server API with a copy of the sample fixture):**
  - Every step worked: a question, a propose request (12 permission prompts answered, the change created and validated, the request marked done when its turn ended), an AskUserQuestion answered with "3000", a 60-second command stopped after 3 seconds, a further message in the same session, an idle stop (timer lowered to 20 s), a restart, and the server stopped with a turn running.
  - **Tokens:** Claude Code's own session file records each message exactly as sent, with nothing around it.
    - The first message read 32,219 cached tokens and wrote 436.
    - A short later message ("Reply with just OK.") wrote 331, which includes the stopped turn's tool result, and produced 4 output tokens.
    - The terminal session used for comparison started at about 41k tokens of context, and inbox delivery adds about 175 tokens per message.
  - The labelled suggestions (D3) came out of this run.
- **In the browser (2026-12-18, the user):** started a session, sent a message, got the answer, and allowed a Write prompt; the file was created and the cost estimate grew with each turn.
  - Found: the tool line ("Edited teste.md") showed above its prompt, as if the edit had already happened. Claude Code names the tool before asking, and `can_use_tool` carries the same `tool_use_id`, so the session now marks that line `replaced` and the panel hides it; the prompt card says what the tool does.

- **CI, task 7.2 (2026-12-18):** lint, tests and size pass on Ubuntu and Windows. The first Linux run failed only because a test used `C:\work\app` as the project root, which is not absolute on Linux; the test now uses an absolute root on every system.

## Goals / Non-Goals

**Goals:**
- The dashboard is a complete replacement for the Claude Code terminal for OpenSpec work: start, chat, approve, answer, stop.
- The same tokens as the terminal, for the same text.
- Nothing runs, and no tokens are spent, unless the user starts a session.

**Non-Goals:**
- Several sessions per project, or picking up a session that was started in a terminal.
- Resuming an old session after it stopped. A new session starts fresh, as a new terminal session would. This can come later with `--resume`.
- Choosing the model, permission mode or other Claude Code settings in the dashboard. The user's own settings apply.
- Slash commands and terminal-only features (for example `/context` or `/compact`). Text is sent as typed. Skills are reached by name, as in D5.
- Showing tool results in full (file contents, command output). One line per step. The files themselves are visible in the dashboard's other pages.
- A way to start the dashboard without a terminal.
- Final styling. Only theme tokens are used. `add-visual-design` restyles the chat.

## Decisions

### D1. One long-lived stream-json process
- **Command:** `claude -p --input-format stream-json --output-format stream-json --verbose --permission-prompt-tool stdio`, `cwd` set to the OpenSpec root, `shell: false`, with the user's environment.
- **Why a long-lived process:**
  - The process keeps the conversation in memory, so each message adds only its own tokens on a warm prompt cache.
  - Nothing wraps the message (the inbox adds about 175 tokens).
- **Alternatives:**
  - **A new `claude -p --resume` per message**, as cui and opcode do. Rejected: each message pays a fresh process, and in practice a prompt-cache write for the whole context.
  - **The Agent SDK** (`@anthropic-ai/claude-agent-sdk`), as claudecodeui and Happy do. Rejected for now: it is a new dependency of several MB, and the CLI's own control protocol already covered permissions in the prototype. If the protocol proves too unstable in the spike (task 1.2), the SDK is the fallback, and it needs the user's approval.
  - **A PTY plus a terminal in the page** (node-pty plus xterm.js). Rejected: a native dependency, more than 50 KB of web JavaScript, and it puts a terminal back in front of the user.
- **Finding `claude`:** the same search as `openspec-cli.ts`, generalized into one helper for both commands:
  - the project's `node_modules/.bin`, then the PATH folders, then `~/.local/bin`, where the native installer puts it even when PATH lacks it
  - a native `claude.exe`, or `claude` on Linux, is spawned directly
  - an npm `.cmd` shim is resolved to the package's `bin` script (`@anthropic-ai/claude-code`) and run with `process.execPath`
- **Lifecycle:**
  - `starting`:
    - Send `initialize`, then poll `mcp_status` once a second until no server is `pending`, for at most 15 seconds.
    - Messages typed meanwhile wait.
    - The `account` field of the `initialize` answer is never stored, logged or shown.
  - `ready` → `busy` during a turn → `ready` after its `result`
  - `waiting` while a permission prompt or question is open
  - `stopped` or `ended` (exited unasked, with the last 20 lines of stderr kept)
  - Stop: close stdin, then kill after 5 seconds.
  - Shutdown: the server's Ctrl+C handler stops the session before exiting. A `process.on('exit')` kill is the last guard.
- **Idle stop after 60 minutes:** Claude Code's prompt cache in this setup lasts an hour (the prototype wrote `ephemeral_1h` cache). After that, the next message pays the same cache write in an old process or a new one. So stopping an idle session saves memory at no token cost. One timer runs only while a session is idle, so there is no polling.

### D2. Reading and writing the stream
- **Parsing:** stdout is read as newline-delimited JSON. Lines that do not parse are kept for the error view and otherwise ignored.
- **What is kept:**
  - `system/init`: session id and model
  - `assistant`: text blocks, and `tool_use` blocks summarized to one line (D4)
  - `user` `tool_result` blocks: error results only, as one line
  - `control_request`: permission and question prompts (D3)
  - `result`: the end of the turn, plus `total_cost_usd`
  - Everything else is ignored.
- **Transcript:** kept in the server's memory as a list of entries `{ seq, kind, text, … }`, capped at 2,000 entries (older entries are dropped from the view, not from the agent). Claude Code keeps the full conversation in its own session file anyway.
- **Writing:** one JSON line per user message or control response. Messages typed during a turn wait in a server-side queue and are written after the turn's `result` (spec: Send messages). Claude Code could accept them mid-turn, but the dashboard keeps the turn boundaries clear and the request states exact.
- **Errors:**
  - A `result` with `is_error: true` that ends the process (for example "Not logged in · Please run /login", exit code 1) makes the session `ended` with that text as the reason.
  - A `result` with `is_error: true` where the process keeps running is shown in the conversation as the turn's error.
- **No partial messages:** `--include-partial-messages` is not used. Text arrives once per assistant step, which keeps traffic and rendering small. It can be added later for a typing effect.

### D3. Permissions and questions
- **Permission prompt:** a `can_use_tool` control request becomes a `permission` entry with the tool name, a one-line summary of the input (file path, command, URL), the full input for a details toggle, and the `permission_suggestions`.
- **Answers:**
  - **Allow:** `{"behavior":"allow","updatedInput":<input>}`
  - **Deny:** `{"behavior":"deny","message":"The user denied this in the Stargaze dashboard."}`
  - **A suggestion:** each entry of `permission_suggestions` becomes its own button, labelled with what it does and where it is kept (`suggestionLabel`). Choosing one sends allow with only that entry as `updatedPermissions` (verified).
    - Seen shapes:
      - `{"type":"setMode","mode":"acceptEdits","destination":"session"}`
      - `{"type":"addRules","rules":[{"toolName":"Skill","ruleContent":"openspec"}],"behavior":"allow","destination":"localSettings"}`
    - Found in task 7.1: a first version sent every suggestion under one "accept edits" button. For a Skill prompt that wrote `Skill(openspec-propose)` into the project's `.claude/settings.local.json`. The terminal offers the same choice, so it stays available, but only under a label that says it is saved.
- **One answer:** the first answer for a `request_id` wins, and later ones get 409. All tabs see the entry change to answered through the event stream.
- **Questions:** when `tool_name` is `AskUserQuestion`, the entry shows each question with its options and a free-text field. The answer is sent as an allow whose `updatedInput` adds `answers`, keyed by question text (verified). For a `multiSelect` question, the chosen labels are joined with `, `.
- **No automatic answers:** Stargaze never answers a prompt by itself. A prompt stays open until the user answers, the turn is stopped, or the session ends.

### D4. One line per tool step
- A small map from tool name to a summary:
  - `Edit`/`Write`: "Edited <relative path>"
  - `Read`: "Read <path>"
  - `Bash`/`PowerShell`: "Ran <first 80 characters of the command>"
  - `Grep`/`Glob`: "Searched <pattern>"
  - `Skill`: "Used skill <name>"
  - `Agent`: "Started a subagent: <description>"
  - anything else: "<tool name>"
- Paths are shown relative to the project root.

### D5. Requests go to the session first
- `deliverQueued` gains a first target. When the dashboard session is `ready` or `busy`, each queued request is sent as a user message. The message is the kind's first line plus the user's text, the same as `requestMessage`, but without the closing `(sent by the user from Stargaze, request <id>)` line. Here the message is the user's own turn in the user's own session, so the line is not needed.
- The session remembers which request a turn came from. When that turn's `result` arrives, the request is marked `done`.
- Order of targets: the dashboard session, then a connected terminal session (inbox), then the queue for `wait`. A running `wait` process still takes precedence, as before, so a request reaches one agent.
- After `add-dashboard-actions` is archived, task 1.1 adds the `sent → done` transition and the session line in the status to `agent-requests` as a MODIFIED delta.

### D6. Server endpoints and events
- **Endpoints:**
  - `GET /api/session`: state, session id, cost, pending prompt ids, and the transcript (optionally `?after=<seq>`)
  - `POST /api/session/start`
  - `POST /api/session/stop`
  - `POST /api/session/message` `{ text }`
  - `POST /api/session/interrupt`
  - `POST /api/session/prompts/:id` `{ answer }`
- All POSTs are behind the existing guard.
- **Events:** the existing event stream gains a second event type, `session`, carrying new transcript entries and state changes, so the page appends without refetching. A reloaded page reads `GET /api/session` and then follows the stream. No second stream is opened.
- **Stopping a turn:** a `control_request` with `subtype: "interrupt"` (verified). The turn ends with `error_during_execution`, and the conversation shows "Stopped by you".

### D7. Page
- A **Session** panel on the shell, open from every page, as a side panel on wide screens and full page on narrow ones:
  - the conversation
  - a message box (Enter sends, Shift+Enter adds a new line)
  - Stop turn, Stop session, the cost
- Assistant text is rendered with the Markdown renderer the document viewer already uses. Tool lines are muted single lines. Permission and question entries are cards with their buttons.
- The shell's agent line (from `add-dashboard-actions`) shows the session state, or "Start session", and still shows a connected terminal session when there is one.
- Request forms are unchanged. Their requests now appear in the conversation when a session runs.
- **Size:** the panel, cards and stream handling are estimated at 4 to 6 KB gzip.
  - Lighter alternative considered: no Markdown rendering for answers (about 0.5 KB less), rejected because answers use lists and code a lot.
  - **Measured (task 1.3, 2026-12-18):** the finished panel, cards and session client brought web JavaScript from 47.3 to 48.4 KB gzip, within the existing 50 KB budget. `size-budget.json` is unchanged and no raise is needed. The Markdown renderer was already in the bundle.

### D8. Project principle
- `openspec/config.yaml` context: "Stargaze never starts an agent" becomes "Stargaze starts the user's own Claude Code only when the user asks, and stops it when asked, when idle, or when the server stops."
- The rest of the write rule is unchanged: new content is written by the agent.
- The v1 order lists `add-dashboard-session` after `add-dashboard-actions`.

## Risks / Trade-offs

- **[The stream-json and control protocol is not fully documented and may change between Claude Code versions]**
  - All protocol handling sits in one module, with tests against a fake `claude` script that replays recorded lines.
  - Unknown lines are ignored.
  - The spike (task 1.2) records the exact shapes and the Claude Code version.
  - The Agent SDK remains a documented fallback, with the user's approval.
- **[A running session holds a process in memory (a few hundred MB)]** It starts only on request, stops after 60 idle minutes, and stops with the server.
- **[The first turns rewrite part of the cache when MCP connectors finish loading late]** Avoided by waiting for `mcp_status` to report no pending server before the first message (verified). The wait is capped at 15 seconds.
- **[A permission prompt left unanswered blocks the turn]** The status line shows "waiting for you" on every page, with a link to the prompt.
- **[The user expects terminal-only features]** The Non-Goals list them. The README says the terminal is still there for them.
- **[Several dashboards for the same project]** Only one server per project runs (existing "Reuse a running dashboard" rule), so one session per project holds.
- **[Login and terms]** Stargaze runs the user's own installed Claude Code on the user's machine with the user's own login, as a script calling `claude -p` would. It embeds no credentials and no SDK.

## Migration Plan

- Nothing to migrate. Without a session the dashboard behaves as after `add-dashboard-actions`.
- Roll back by removing the release. No files are left behind: the transcript lives in memory, and Claude Code keeps its own session files as it always does.

## Open Questions

- Found in add-dashboard-actions task 6.1, outside this change: `connect` prints "sent N queued requests" before the session has read them, which reads as if they had arrived. Reword it in a later change. (The other note from that test, naming the project a terminal session belongs to, is done in task 6.4.)

- Whether to show partial text as it is typed (`--include-partial-messages`) later. It changes neither the spec nor the tasks.
