# Design

## Context

- See proposal.md (Why) for the motivation. The requirements are in `specs/agent-requests` and `specs/cli-actions`.
- Stargaze already has the parts this change builds on:
  - a local-only server with an Origin and session-token guard on every POST (`src/server/guard.ts`)
  - a file watcher that pushes change scopes to the page over server-sent events (`src/server/watcher.ts`, `events.ts`)
  - project-level files in `openspec/.stargaze/` (`groups.yaml`)
  - an agent command that blocks cheaply without the server: `stargaze approval wait`, with `fs.watch` plus a slow poll fallback
- Every user runs their own Claude Code on their own machine. Stargaze must never start an agent, and the user's token cost must not exceed plain terminal use.
- **Claude Code's cross-session messaging** (2.1.224+, 2.1.234+ on native Windows; tested on 2.1.351):
  - Each interactive session binds an inbox: a Unix socket, or a named pipe on Windows.
  - Its address and a per-session token are exported to the session's Bash commands as `CLAUDE_CODE_MESSAGING_SOCKET` and `CLAUDE_CODE_MESSAGING_TOKEN`.
  - A message sent to the inbox starts a new turn when the session is idle, or is read between tool calls when it is busy.
  - Tested on 2026-12-17: a separate process that read the address and token from a file delivered a message. The harness wrapped it in a notice of about 150 to 200 input tokens.
- **Channels** (MCP push into a session) would cost about 15 tokens per message, but the user's organization policy blocks them. They remain a possible later replacement if an admin enables them (`channelsEnabled`). Rechecked on 2026-12-18 (Claude Code 2.1.352) with a minimal channel server: the session prints `--dangerously-load-development-channels blocked by org policy (server:stargaze)` and drops inbound messages. Over a long session a channel would cost less than the inbox: each inbox message's notice (about 175 tokens) stays in context and is re-read on every later call, against about 15 tokens per channel message plus the server's short instructions.
- The OpenSpec CLI can be a standalone executable (`openspec.exe` on this machine) or an npm install (`.cmd` shim on Windows, a script on Linux). `openspec archive` has `--yes` and `--json`. Its help says the CLI's deterministic spec merge is in maintenance mode but still supported. The agent's archive skill follows the same merge rules.

## Goals / Non-Goals

**Goals:**
- A request sent from the dashboard reaches the agent like typed text, with no tool call and no output tokens.
- Zero agent activity while idle.
- Deterministic actions never touch the model.

**Non-Goals:**
- Starting, stopping or configuring the agent, or choosing its model.
- Showing the agent's chat in the dashboard, or collecting its answers there. Answers stay in the terminal, as they are today. Progress is visible live through `tasks.md` checkboxes, artifact status and logs.
- `openspec init` from the dashboard. It is planned for the end of v1 (a welcome screen with a prominent button), as a separate step. Stargaze still needs an existing OpenSpec root to start.
- Several people sharing one dashboard, accounts or roles.
- Other CLI actions (validate, sync) for now. The `cli-actions` capability leaves room for them.

## Decisions

### D1. Deliver into the session's inbox
- **Connecting:** the user types `! npx openspec-stargaze connect` in their Claude Code session. A `!` command runs in the session's own shell without the model, so it costs no tokens. It should inherit the two messaging variables, since Claude Code exports them to Bash commands. Task 3.1 confirms this for `!` commands. If they are missing there, the fallback is asking the agent to run `connect` once, which costs one tool call per session.
  - **Result of task 3.1 (2026-12-18, Claude Code 2.1.352, Windows):** confirmed. `! node dist/cli/index.js connect` in a real session saw both variables, printed `Connected: dashboard requests for stargaze will arrive in this session.`, and the test message arrived in the same session as a message from another Claude session. The fallback is not needed.
  - `connect` finds the OpenSpec root from the current folder and writes the connection file (D2).
  - It prints one line, then sends a short test message through the inbox. The test message appears in that session as a one-line notice, which confirms that delivery works.
  - Without the variables (older Claude Code, `--bare`, another agent), it explains that and points to the `wait` fallback (D5).
- **Sending:**
  - The server opens the inbox and writes two newline-terminated lines: `{"type":"auth","token":"<token>"}`, then `{"type":"user","message":{"role":"user","content":"<message>"}}`. Then it closes the connection.
  - The inbox returns no acknowledgement. A failed connection (the pipe or socket is gone) or an error before the write finishes counts as not delivered.
- **The message format is not in Claude Code's public docs.** It was found in the Claude Code executable after two simpler formats were dropped silently. To contain that risk:
  - Delivery is in one module, `src/stargaze/inbox.ts`. Stargaze's own stores live in `src/stargaze/`, because `src/core/` only reads.
  - The `connect` test message tells the user right away whether delivery works.
  - A failed delivery leaves the request queued, where `wait` (D5) can still serve it.
- **Alternative: a channel (MCP push).** About 15 tokens of overhead, but blocked by the organization's policy, and it is a research preview that needs a special launch flag. Kept as a possible later replacement behind the same module.
- **Alternative: the agent polls the queue with `wait` as its main path.** It costs a tool call (output tokens) per request plus a background-task notice. Kept only as the fallback.
- **Alternative: Stargaze launches `claude -p` per request.** Rejected because it breaks the rule that Stargaze never starts an agent. It would also pay a fresh session's full context for every request.

### D2. The connection file
- It is stored in `~/.stargaze/connections/<hash of the project root>.json`, outside the project so it is never committed. It holds `{ root, address, token, connectedAt }`. On Linux it is written with mode `0600`.
- One session per project: a new `connect` replaces the old one. `stargaze disconnect` deletes the file.
- **Presence:** the server checks that the inbox address still exists (it opens and closes it without sending anything) when it builds the `/api/agent` response, which happens on page load or on a watcher event. No timer runs. A file left behind after the session closed reads as not connected.
- The token lets a process deliver into that session. Anyone who can read the user's home folder can already type in their terminal, so this adds no new trust boundary. The file is still kept out of the project, and never served by the server.

### D3. What a delivered message says
- Each kind maps to one line naming the OpenSpec workflow, followed by the user's text unchanged. This is what the user would have typed in the terminal:

  | Kind | Message (first line) |
  |---|---|
  | propose | `Use openspec-propose with the text below.` |
  | explore | `Use openspec-explore on the text below[ for change X].` |
  | revise | `Use openspec-update-change on change X with the text below.` |
  | implement | `Use openspec-apply-change on change X[; stop after section S].` |
  | verify | `Use openspec-verify-change on change X.` |
  | archive (fallback only, cli-actions) | `Use openspec-archive-change on change X.` |
  | other | `About change X: do what the text below asks.` |

- The message ends with `(sent by the user from Stargaze, request <id>)`. That helps the agent see the message as the user's own, and lets both sides refer to the request.
- Slash commands don't run when they arrive as messages, so skill names are written in words.

### D4. Token budget
Compared with typing the same request in a terminal:

| Cost | Terminal | Stargaze |
|---|---|---|
| The user's text | n | n plus one workflow line (about 15 tokens) |
| Per request | 0 | the notice Claude Code adds to inbox messages, about 150 to 200 input tokens, no output tokens |
| Idle | 0 | 0 |
| Archive | an agent session using the archive workflow (several thousand tokens) | 0 (D7) |
| "Where are we?" questions | an agent reads files | 0 (the dashboard) |
| Approvals | the chat goes back and forth | 0 (already in place) |

- The per-request notice is the only cost above the terminal, and Claude Code adds it, not Stargaze. Input tokens are much cheaper than output tokens, and the zero-token actions more than offset it over a working day. The user accepted this on 2026-12-17.
- **The `wait` fallback costs more:** one tool call and its output (about 100 tokens) per request, plus the background-task notice.
- **Context growth:** one long session accumulates context, as a long terminal session does. The dashboard suggests a fresh session per change. A new session only needs `connect` again.

### D5. Queue and `wait` fallback
- Every request is first written as `<id>.json` in `openspec/.stargaze/requests/`. It holds `{ id, kind, change, text, options, state, createdAt, sentAt, finishedAt }`, written to a temporary file and then renamed, as reviews are.
- **New id:** the highest existing id + 1, created with the exclusive flag (`wx`). On a collision, try the next id.
- **States:**
  - `queued`: no connected session yet, or delivery failed
  - `sent`: delivered into the inbox
  - `taken`: picked up by `wait`
  - `done`: finished through `wait --done`
  - `cancelled`

  For inbox delivery, `sent` is final as far as Stargaze knows. The work itself shows in the change's files.
- **Delivering the queue:** the server delivers queued requests, oldest first and one connection each, when a request is created or resent. `stargaze connect` delivers the ones queued before it, so this works even without a running dashboard, and the server needs no watcher on the home folder. `connect` and `disconnect` also write or remove `requests/session.json` (no token, only the time), so the dashboard's existing watcher notices the change. Deliveries in one process run one at a time, 500 ms apart, because Claude Code refuses rapid bursts.
- **`stargaze request wait [--done <id>] [--timeout <duration>]`** is for agents without an inbox:
  - It marks the given request done, then claims the oldest queued request with `<id>.lock` (`wx`) and prints it in the D3 format plus `Then: <command> request wait --done <id>`.
  - It blocks with `fs.watch` and the slow poll fallback.
  - The command form printed is the one used to start it.
  - The server does not deliver to the inbox while a `wait` process holds `requests/waiting-<pid>.json` with a live pid. That way a request goes to exactly one agent.
- **Result of task 6.1 (2026-12-18, Claude Code 2.1.352, Windows, fixture project):**
  - Inbox: a request queued before `connect` was delivered on `connect` and marked sent. The agent loaded openspec-explore and answered correctly.
  - Two side effects:
    - The agent answered the `!` command before the messages arrived, saying the request had not reached it yet. The inbox delivers between turns.
    - Each message is framed as coming from another Claude session.
  - `wait`: the request was taken within milliseconds and marked done.
  - **Known limitation:** the agent ran `request wait --done <id>` in the same command as its work, before writing its answer. That marked the request done and blocked the turn on the next `wait` (no timeout), so the answer never appeared until the user pressed Esc. The printed `Then:` line invites this.
  - Both points are left to `add-dashboard-session`, which replaces these paths as the main one and shows answers in the dashboard.
- **Keeping the folder small:** finished requests older than the 50 most recent are deleted when a new request is created.
- **Version control:** Stargaze doesn't touch `.gitignore`. The README suggests ignoring `openspec/.stargaze/requests/`.

### D6. Server and page
- **Endpoints**, all POSTs behind the existing guard:
  - `GET /api/requests[?change=]`
  - `GET /api/agent`: connected or not, and since when
  - `POST /api/requests`: create and deliver
  - `POST /api/requests/:id/cancel`: queued only
  - `POST /api/requests/:id/resend`: queued only, delivers now
  - `POST /api/changes/:id/archive`
- The watcher maps `openspec/.stargaze/requests/**` to a new `requests` scope, so the page refetches only the request list.
- **Page:**
  - a "New change" and "Ask" form on home
  - a request bar on the change page: Revise, Implement (section select), Verify, Other, Archive
  - one request list component, used on both pages
  - an agent connection line in the shell: connected, or the `connect` line with a copy button
- When the agent is busy, a delivered request is read between its steps, just like text the user types while it works. The form says so when the request is sent.
- Visual choices use only theme tokens. Final styling belongs to `add-visual-design`.

### D7. Running `openspec archive` without a shell
- **Finding the CLI:** first the project's `node_modules/.bin`, then each PATH directory. For each candidate:
  - **`openspec.exe`, or `openspec` on Linux:** spawned directly.
  - **`openspec.cmd` on Windows:** Node refuses to spawn `.cmd` files without a shell. Stargaze reads the package's `bin` entry from the `@fission-ai/openspec/package.json` next to it (in the global and local npm layouts) and runs it with `process.execPath`.
  - If none works, the CLI is unavailable (spec: OpenSpec CLI availability).
- **Running it:** `spawn(file, ['archive', id, '--yes', '--json'], { cwd: root, shell: false })`, with a 2-minute kill timer and a single-flight lock in the server. The id must match an active change from the reader before anything runs.
- **Result:**
  - With `--json` the result can be read reliably. The raw output is kept to show on errors.
  - On success, the page navigates to the archived change, found by its new folder name.
- **On failure:**
  - The dialog shows the CLI's output and "Ask the agent to archive".
  - That button creates an `archive` request (D3), which uses the agent's archive skill and costs tokens.
  - It is offered only after a CLI failure, and only by the user's click.
- **Alternative: reimplementing the spec merge in Stargaze.** Rejected because it duplicates OpenSpec logic that may change.

### D8. Project write rule
- This change updates the context in this repository's `openspec/config.yaml`:
  - Stargaze writes its own files inside `.stargaze/` folders (`openspec/.stargaze/` and `~/.stargaze/`).
  - After the user confirms in the dashboard, it may perform any deterministic action the user could do by hand or with the `openspec` CLI.
  - New content (proposals, specs, designs, tasks, code) is always written by the agent.
  - The plan order includes `add-dashboard-actions` before `add-visual-design` finishes, and `openspec init` from the dashboard at the end of v1.
- That is a planning file, so it is edited as the first task, not by Stargaze at runtime.

## Risks / Trade-offs

- **[The inbox message format is undocumented and may change]** → One module, a test message on `connect`, failed deliveries stay queued, and `wait` remains available. Channels can replace it if they become available.
- **[Inbox messages arrive as "from another session"]** → The agent may treat them with more caution than typed text, for example by asking for confirmation in the terminal before implementing. The user accepted this. The closing line (D3) says the text comes from the user's dashboard.
- **[A session that bypasses permission prompts holds inbox messages]** → Claude Code shows an approval dialog in that session. The README explains it. Normal and auto modes deliver.
- **[Delivery can't be confirmed]** → The inbox sends no acknowledgement. `sent` means written to the inbox. The `connect` test message checks the path once per session.
- **[Bursts and repeats]** → Claude Code refuses rapid bursts and drops identical repeats. Queued requests are delivered one at a time, and the form disables Send while a delivery is in progress.
- **[The CLI spec merge is in maintenance mode]** → It remains supported. If it fails, the user can ask the agent to archive (D7).
- **[The request text reaches the agent as an instruction]** → It is the local user's own text, sent through the guarded local server. It is the same trust as typing it in the terminal.
- **[`fs.watch` is unreliable on some file systems]** → The same slow poll fallback as `approval wait`.

## Migration Plan

Nothing to migrate. The feature is unused until the user connects a session or sends a request. To roll back, remove the release. Leftover `openspec/.stargaze/requests/` and `~/.stargaze/connections/` files are inert and can be deleted.
