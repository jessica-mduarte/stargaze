# Proposal

## Why

Today Stargaze only shows the work. Starting a change, asking for a revision, implementing, or archiving still means typing in a terminal. Some colleagues use only the OpenSpec side and don't program, so for them the terminal is the main obstacle.

Stargaze is a GUI proxy for talking to OpenSpec. It gives full visibility and full organization of the project. It should let a person run the OpenSpec lifecycle from the dashboard: propose, explore, revise, approve, implement, verify and archive. It must never cost more model tokens than chatting with the agent in a terminal would.

## What Changes

- **Request the agent from the dashboard:** forms on the home and change pages for the actions that need the model:
  - propose a new change
  - explore or ask a question
  - revise the plan
  - implement (all tasks or up to a section)
  - verify
  - a free-text request about a change

  Stargaze never starts an agent itself.
- **Delivery straight into the user's own Claude Code session:** each person runs Claude Code on their own machine. They connect a session once by typing `! npx openspec-stargaze connect` in it. That command records the session's cross-session inbox address and token, a Claude Code feature, in a private file. From then on, the dashboard posts each request into that session as a message, as if the user had typed it.
  - The agent makes no tool calls and produces no output to receive a request.
  - An idle session uses no tokens.
  - The agent's answers appear in its terminal, as they do today. The dashboard shows the progress from the files the agent writes.
- **A queue for when no session is connected:** requests are kept as small files in `openspec/.stargaze/requests/` and delivered when a session connects. Some agents can't receive inbox messages: other agents, older Claude Code versions, or an inbox format that changed. For them, `stargaze request wait` prints queued requests, as the fallback.
- **Deterministic actions run with no agent:** archiving a change runs `openspec archive` directly from the dashboard after a confirmation, with no tokens used. If the CLI fails, the dashboard shows its error and offers a button to send the archive to the agent instead, which does use tokens. The user chooses. Approvals already work this way and stay unchanged.
- **No roles or accounts:** whoever opens the local dashboard approves and archives.
- **Project write rule:** the rule that Stargaze writes only inside `.stargaze/` folders becomes a broader principle:
  - After the user confirms, Stargaze may perform any deterministic action the user could do by hand or with the `openspec` CLI. Archive is the first such action.
  - New content (proposals, specs, designs, tasks, code) is always written by the agent.

  The project context in `openspec/config.yaml` is updated to say so, and to list this change in the plan order.

## Capabilities

### New Capabilities
- `agent-requests`: request kinds, the dashboard forms and request list, connecting a Claude Code session, delivery into its inbox, the request files and queue, and the `stargaze request wait` fallback.
- `cli-actions`: OpenSpec CLI commands the dashboard runs itself with no agent (archive in this change), with confirmation, output display, the agent fallback on failure, and the conditions that block them.

### Modified Capabilities
<!-- None. Existing pages gain buttons that the new capabilities define; their own requirements do not change. -->

## Impact

- **Order:** depends on the four archived v1 changes (it uses the reader, the review files, the live events and the shell). It is implemented before `add-visual-design` is finished, because the user wants every feature built before the final visual work. `add-visual-design` stays open, also restyles the new screens, and is archived last.
- **Later:** `openspec init` from the dashboard, a welcome screen with a prominent button for folders that have no OpenSpec root yet, is planned for the end of v1. It is not part of this change. Stargaze still needs an existing OpenSpec root to start.
- **Code:**
  - `src/cli/`: new `connect`, `disconnect` and `request` commands (`wait`, `status`)
  - `src/core/`: request files, the connection file, and inbox delivery
  - `src/server/`: endpoints to create, cancel and resend requests and to archive, plus watcher scopes for the queue
  - `web/`: forms, the request list, an agent connection indicator and the archive dialog
- **Project files:**
  - `openspec/config.yaml` context lines in this repository change, as described above.
  - In user projects, Stargaze writes request files inside `openspec/.stargaze/`, and the connection file inside `~/.stargaze/`.
  - Other files change only through a CLI action the user confirms.
- **Lightweight impact:**
  - New dependencies: none. Delivery uses Node's `net`, the CLI uses `child_process`, and the queue uses the file watching the server already does.
  - Background work in the dashboard server: none added while idle. One short connection per request, and the `openspec` process only when the user confirms an archive.
  - Background work in the agent: none with inbox delivery. The `wait` fallback is one sleeping process.
  - Startup cost and bundled assets: unchanged, apart from the new frontend code within the existing JavaScript budget.
- **Tokens:** a delivered request costs what typing it costs, plus the short notice Claude Code adds to every inbox message (measured at about 150 to 200 input tokens, no output tokens). Channels would cost less, but this organization's policy blocks them. Archive, approvals and status cost zero tokens. The design gives the numbers.
