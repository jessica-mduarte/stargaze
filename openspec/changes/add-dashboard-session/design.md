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
- **The executable:** on this machine Claude Code is the native `claude.exe` in `~/.local/bin`. An npm install gives a `.cmd` shim on Windows and a script on Linux.
- **Budgets:** web JavaScript is at 47.3 of 50 KB gzip. Runtime dependencies are chokidar, open and yaml.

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
  - `starting` → `ready` (after the `system/init` line, or after the first prompt is accepted if init comes later) → `busy` during a turn → `ready` after its `result`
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
- **No partial messages:** `--include-partial-messages` is not used. Text arrives once per assistant step, which keeps traffic and rendering small. It can be added later for a typing effect.

### D3. Permissions and questions
- **Permission prompt:** a `can_use_tool` control request becomes a `permission` entry with the tool name, a one-line summary of the input (file path, command, URL), the full input for a details toggle, and the `permission_suggestions`.
- **Answers:**
  - **Allow:** `{"behavior":"allow","updatedInput":<input>}`
  - **Deny:** `{"behavior":"deny","message":"The user denied this in the Stargaze dashboard."}`
  - **A suggestion** (for example `setMode acceptEdits`): allow, plus the suggestion passed back as `updatedPermissions`. The spike checks this exact field (task 1.2).
- **One answer:** the first answer for a `request_id` wins, and later ones get 409. All tabs see the entry change to answered through the event stream.
- **Questions:** when `tool_name` is `AskUserQuestion`, the entry shows the questions and their options. The answer is sent as an allow whose `updatedInput` carries the chosen answers, the way the Agent SDK answers it. The spike confirms the shape (task 1.2). If that shape fails, the fallback is to deny with the user's answer as the message, which the agent reads as the reply.
- **No automatic answers:** Stargaze never answers a prompt by itself. A prompt stays open until the user answers, the turn is stopped, or the session ends.

### D4. One line per tool step
- A small map from tool name to a summary:
  - `Edit`/`Write`: "Edited <relative path>"
  - `Read`: "Read <path>"
  - `Bash`: "Ran <first 80 characters of the command>"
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
- **Stopping a turn:** first a `control_request` with `subtype: "interrupt"` (what the Agent SDK sends). If the spike shows the CLI ignores it, the fallback is to stop the process and start a new one with `--resume <session_id>`. The fallback keeps the conversation but pays one cache read of the context.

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
  - The budget in `size-budget.json` rises from 50 to the figure the user approves (proposed 56 KB). Task 1.3 measures before that.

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
- **[The first turns rewrite part of the cache when MCP connectors finish loading late]** This is a one-time cost of about 3k tokens per session, also present in terminal sessions. The spike checks whether waiting for the MCP servers to be ready before the first message avoids it.
- **[A permission prompt left unanswered blocks the turn]** The status line shows "waiting for you" on every page, with a link to the prompt.
- **[The user expects terminal-only features]** The Non-Goals list them. The README says the terminal is still there for them.
- **[Several dashboards for the same project]** Only one server per project runs (existing "Reuse a running dashboard" rule), so one session per project holds.
- **[Login and terms]** Stargaze runs the user's own installed Claude Code on the user's machine with the user's own login, as a script calling `claude -p` would. It embeds no credentials and no SDK.

## Migration Plan

- Nothing to migrate. Without a session the dashboard behaves as after `add-dashboard-actions`.
- Roll back by removing the release. No files are left behind: the transcript lives in memory, and Claude Code keeps its own session files as it always does.

## Open Questions

- The exact web JavaScript figure for the budget. Task 1.3 measures it, and the user approves the number.
- Whether to show partial text as it is typed (`--include-partial-messages`) later. It changes neither the spec nor the tasks.
