# Proposal

## Why

`add-dashboard-actions` sends requests into a Claude Code session the user opened in a terminal. The user still needs that terminal, even the one in VS Code, to start the session, connect it, read the agent's answers and approve its tool use. The goal of Stargaze is that a person runs the whole OpenSpec lifecycle from the dashboard alone. So the dashboard must run the agent conversation itself, and never cost more tokens than the terminal.

A prototype on 2026-12-18 (Claude Code 2.1.352, Windows) showed this is possible with no new dependency:
- One long-lived `claude` process in stream-json mode kept the same session across messages.
- Each new message added only its own tokens, on a warm prompt cache (36 tokens written for a short request).
- The starting context was smaller than an interactive terminal session's (about 29k against 41k).
- Tool permission prompts arrived as `can_use_tool` control requests that the caller answers.

## What Changes

- **Agent session run by the dashboard:**
  - From the dashboard, the user starts a session of their own installed Claude Code for the project.
  - The Stargaze server runs one long-lived `claude` process in stream-json mode, in the project root, with the user's own settings, skills and login.
  - Nothing starts until the user asks. The user can stop the session at any time.
  - An idle session stops by itself after the prompt cache would have expired anyway, which costs no extra tokens.
- **Chat in the dashboard:**
  - A conversation panel to type messages, with the agent's answers shown as they arrive.
  - Each tool step shown as one short line, for example "Edited tasks.md".
  - A stop button for the current turn.
  - The session's running cost, as Claude Code reports it.
- **Approvals in the dashboard:**
  - When the agent wants to use a tool that needs permission, the dashboard shows what it wants to do, with Allow, Deny and the session-wide options Claude Code suggests (for example "accept edits").
  - Questions the agent asks the user (multiple choice) are answered in the dashboard.
- **Requests go to the dashboard session first:**
  - The request forms of `add-dashboard-actions` (propose, explore, revise, implement, verify, other, and the archive fallback) deliver into the dashboard session when one is running.
  - Such a request becomes done when the agent finishes that turn.
  - Without a running dashboard session, delivery works as before: a terminal session connected with `stargaze connect`, then the queue.
- **Project principle updated:** Stargaze may start the user's own Claude Code, but only when the user asks. New content is still written by the agent, never by Stargaze.

## Capabilities

### New Capabilities
- `agent-session`: starting, running and stopping the dashboard's Claude Code session; the chat (messages, streamed answers, tool steps, stopping a turn, cost); tool permission and question prompts answered in the dashboard; and how requests are delivered to the session.

### Modified Capabilities
- `agent-requests`: "Request states" (a request sent to the dashboard session becomes done when its turn ends) and "Agent connection status" (shows the dashboard session, offers to start one, and names the project a terminal session is connected to).

## Impact

- **Order:**
  - This change depends on `add-dashboard-actions`, and that change must be archived before this one is applied. It reuses the request kinds, the message lines, the request list and the delivery module.
  - It is implemented before `add-visual-design` is finished, which also restyles the chat.
  - `openspec/config.yaml` lists this change in the v1 order.
- **Code:**
  - `src/stargaze/`: a session module (process, stream parsing, transcript, control requests, idle stop) and finding the `claude` executable
  - `src/stargaze/dispatch.ts`: tries the dashboard session first
  - `src/server/`: session endpoints and session events on the existing event stream
  - `web/`: a chat panel, permission and question cards, and the session state in the shell
- **Behavior of the terminal path:** unchanged. `stargaze connect`, inbox delivery and `request wait` remain for people who prefer the terminal.
- **Lightweight impact (needs approval):**
  - **New dependencies:** none. The process uses Node's `child_process`, and streaming reuses the existing server-sent events.
  - **Background work:**
    - One `claude` process per project while a session runs. It uses memory but no CPU or tokens while waiting.
    - It starts only when the user asks, and stops on request, after 60 idle minutes, or when the server stops.
    - With no session, nothing changes.
  - **Bundled assets:** the chat UI was estimated at 4 to 6 KB gzip, which would have needed a budget raise. Measured during apply, it added 1.1 KB (47.3 → 48.4 of 50 KB), so the budget stays as it is.
  - **Startup cost:** unchanged. The `claude` executable is found only when a session starts.
- **Tokens:** a message costs what typing it in a terminal costs. Claude Code adds no notice around it. The starting context is smaller than an interactive session's.
- **Still needs a terminal once:** starting the dashboard itself (`npx openspec-stargaze`). A launcher without a terminal is not part of this change.
