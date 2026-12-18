# Tasks

## 1. Prerequisites and spike

- [x] 1.1 After `add-dashboard-actions` is archived, add a MODIFIED delta of `agent-requests` to this change: in "Request states", `done` can also be reached when the dashboard session finishes the request's turn; in "Agent connection status", the dashboard session is shown when one runs. Update `openspec/config.yaml` as in design D8. Verify that `openspec validate add-dashboard-session --strict` and `openspec validate --all` pass
- [x] 1.2 Spike with a throwaway script against the real `claude`, no project code. Record in the design, with the Claude Code version, the exact line shapes for: deny with a message; allow with a permission suggestion (`updatedPermissions`); an `AskUserQuestion` prompt and its answer; `interrupt` as a control request; when `system/init` arrives; whether waiting for MCP servers before the first message avoids the cache rewrite of turn 2; and stderr plus the exit code when not logged in. Adjust D3 and D6 to what works. Done when the design states each shape as verified
- [x] 1.3 Build a rough chat panel behind a flag and measure its gzip size with `npm run size`. Ask the user to approve the new web JavaScript budget, then set it in `size-budget.json`. Verify `npm run size` passes with the approved figure

## 2. Finding Claude Code

- [x] 2.1 Generalize `src/stargaze/openspec-cli.ts` into one command finder used by both `openspec` and `claude`: `node_modules/.bin`, then PATH, then `~/.local/bin` for `claude`; native executables spawned directly; npm `.cmd` shims resolved to the package `bin` script (`@fission-ai/openspec`, `@anthropic-ai/claude-code`). Verify with unit tests over temporary folders for the Windows and Linux layouts, including the not-found case, and that the existing archive tests still pass

## 3. Session core

- [x] 3.1 Add `src/stargaze/session.ts`: spawn the D1 command without a shell, parse stdout lines (D2), keep the capped transcript, track the states starting, ready, busy, waiting, stopped and ended, keep the last 20 stderr lines, queue messages during a turn, and emit entries and state changes to listeners. Verify with unit tests against a fake `claude` Node script that replays recorded stream-json lines from the spike: one turn, two queued messages in order, an unparsable line ignored, and an unexpected exit with stderr
- [x] 3.2 Add permission and question prompts (D3): `permission` entries with a summary and suggestions, allow, deny and suggestion answers in the shapes verified in 1.2, `AskUserQuestion` answers, and first answer wins. Verify with fake-script tests that check the exact control responses written, and that a second answer is refused
- [x] 3.3 Add the one-line tool summaries (D4) with project-relative paths. Verify with unit tests for each mapped tool and the fallback
- [x] 3.4 Add stop (close stdin, kill after 5 s), interrupt (D6, with the `--resume` fallback if 1.2 required it), the 60-minute idle stop, and the kill on server shutdown and process exit. Verify with fake-script tests using fake timers: idle stop fires only when no turn runs and no prompt is open, interrupt keeps the session usable, and no child process is left after shutdown

## 4. Requests through the session

- [x] 4.1 Make `deliverQueued` send to the dashboard session first (D5): the kind's first line plus the text, without the closing Stargaze line, mark `sent`, and mark `done` when that turn's `result` arrives. Keep the existing order after it (`wait` holder, inbox, queue). Verify with unit tests: session running → sent then done; session stopped → inbox; a `wait` process → left queued; two requests in order across two turns

## 5. Server

- [x] 5.1 Add the D6 endpoints behind the existing guard, the single session per server, and the `Claude Code not found` error. Verify with server tests using the fake script: start, message, prompt answer (and 409 on a second answer), interrupt, stop, transcript with `?after=`, and that a POST from another origin is refused and reaches no session
- [x] 5.2 Add the `session` event type to the existing event stream, carrying new entries and state changes. Verify with a server test that a connected event client receives entries in order during a fake turn, and that `changed` events still work
- [x] 5.3 Stop the session in the Ctrl+C shutdown path. Verify with a test that starts the server with a fake session, triggers shutdown, and finds no child process left. Update `docs/actions.md` and the README with the dashboard session (start, approvals, stop, idle stop, what still needs a terminal)

## 6. Page

- [x] 6.1 Add the session client in `web/src/api/` (state, transcript, `session` events, reload with `?after=`). Verify with tests that entries append in order and a reload restores the transcript
- [x] 6.2 Add the Session panel (D7): the conversation with Markdown answers and tool lines, the message box (Enter sends, Shift+Enter new line, empty text not sent), waiting messages, Stop turn, Stop session, and the estimated cost. Use theme tokens only. Verify with component tests for sending, waiting during a turn, stopping, and the ended state with Claude Code's message
- [x] 6.3 Add permission and question cards with Allow, Deny, the suggestions and the details toggle, plus the answered state shared across tabs. Verify with component tests for each answer and for a prompt answered in another tab
- [x] 6.4 Show the session state in the shell's agent line on every page (Start session, running, busy, waiting for you with a link to the prompt, stopped), and keep the connected terminal session line. Verify with component tests for each state and with the existing request-form tests still passing

## 7. Integration

- [x] 7.1 End to end on Windows on a fixture project with the real Claude Code: start a session from the dashboard, ask a question, send a propose request and approve its file writes, answer a question from the agent, stop a turn, let a session stop when idle (with the timer lowered for the test), and stop the server. Compare the cache tokens of a short message with typing the same text in a terminal session. Record the result in the design
- [ ] 7.2 Run `npm run lint`, `npm test` and `npm run size` on Windows and on Linux (CI), and verify all pass within the approved budgets

## Workflow follow-up

- Archive `add-dashboard-session`, then continue with `add-visual-design`, which restyles the Session panel.
