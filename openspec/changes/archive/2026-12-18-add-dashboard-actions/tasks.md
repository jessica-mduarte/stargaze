# Tasks

## 1. Project rules

- [x] 1.1 Update the context in `openspec/config.yaml` with the write principle from design D8 (own files in `.stargaze/` folders, deterministic actions after the user confirms, new content only by the agent). Put `add-dashboard-actions` in the plan order before `add-visual-design` finishes, and `openspec init` from the dashboard at the end of v1. Verify `openspec validate --all` still passes and the file parses as YAML

## 2. Requests and connection (core)

- [x] 2.1 Add the request model and file store in `src/stargaze/requests.ts`: read all, create with an increasing id and `wx`, atomic rewrite, the states queued, sent, taken, done and cancelled, claim with `<id>.lock`, cancel, resend, and prune to 50 finished. Verify with unit tests for id collisions, two claimers racing for one request (exactly one wins), atomic writes, pruning, and no folder created until the first request
- [x] 2.2 Add the connection file in `~/.stargaze/connections/<hash>.json` (write, replace, remove, mode `0600` on Linux) and the presence check that opens and closes the inbox without sending. Verify with unit tests over a temporary home folder: a live fake inbox reads as connected, and a missing one reads as not connected
- [x] 2.3 Add `src/stargaze/inbox.ts`: build the D3 message for each kind, then send the auth line and the user-message line and close, treating a connection error as not delivered. Verify with unit tests against a fake inbox server (named pipe on Windows, Unix socket on Linux) that check the exact lines received, the message text per kind, and the not-delivered case

## 3. Agent commands

- [x] 3.1 Implement `stargaze connect` and `stargaze disconnect`: find the root, write or remove the connection file, send the test message, and give the one-line output and the error with exit code 1 when the inbox variables are missing. Verify with CLI tests using a fake inbox. Then check by hand, in a real Claude Code session, that `! npx openspec-stargaze connect` sees the variables and the test message arrives. Record the result in the design
- [x] 3.2 Implement `stargaze request wait` with `--done` and `--timeout`, using `fs.watch` plus the slow poll fallback, `requests/waiting-<pid>.json` while waiting, and the exit codes 0, 1 and 2. Print the D3 message plus the `--done` line in the invoking command form. Verify with CLI tests for every `wait` scenario in the agent-requests spec, including no output before a request arrives, and snapshot tests that the added lines stay under 200 characters
- [x] 3.3 Implement `stargaze request status` and the help for `connect`, `disconnect` and `request`, plus their lines in the main usage text. Verify with CLI tests of the single-line status and the help output

## 4. Server

- [x] 4.1 Add `GET /api/requests`, `GET /api/agent`, and the create, cancel and resend endpoints behind the guard, with input validation (kind, an existing active change where needed, non-empty text). Creating delivers at once when a session is connected and no `wait` is running. Verify with request tests for each endpoint, delivery to a fake inbox, staying queued when none is connected or a `wait` runs, a 403 for a foreign origin, and a 400 for empty text
- [x] 4.2 Map `openspec/.stargaze/requests/**` to a `requests` watcher scope, and have `stargaze connect` deliver queued requests oldest first and write `requests/session.json` (design D5). Verify with a watcher test that a new request file emits only that scope, and a connect test that requests queued before it are delivered in order
- [x] 4.3 Implement CLI lookup (`node_modules/.bin`, then PATH; `.exe`, a plain script, or a `.cmd` resolved to the package `bin` run with `process.execPath`). Verify with unit tests over fixture folders for the Windows and Linux layouts and for the not-found case
- [x] 4.4 Implement `POST /api/changes/:id/archive`: active-change check, single-flight lock, `spawn` with no shell, `--yes --json`, a 2-minute timeout, and a result with the archived folder name or the error output. Verify with request tests using a fake `openspec` script for success, non-zero exit, timeout, unknown change (404), a second concurrent call, and that no request file is created

## 5. Dashboard

- [x] 5.1 Add the API types and the live request list component (state, kind, change, text, times, and cancel and resend for queued requests). Verify with component tests for each state
- [x] 5.2 Add the agent connection line in the shell: connected since when, or "No agent connected" with the `connect` line and a copy button. Verify with component tests for both states and the copy action
- [x] 5.3 Add "New change" and "Ask" on the home page, plus the unfinished and recent requests, with the note that a busy agent reads the request between its steps. Verify with component tests for the propose scenario and the empty-text scenario
- [x] 5.4 Add the change-page request bar (Revise, Implement with section choice, Verify, Other) and that change's requests. Verify with component tests for "implement up to a section" and that archived changes show no bar
- [x] 5.5 Add the archive dialog: summary of spec deltas, tasks and review state; "Archive anyway" when work is unfinished; a disabled button with the terminal command when the CLI is missing; the output on failure with "Ask the agent to archive" and its token note; navigation to the archived change on success. Verify with component tests for every cli-actions scenario
- [x] 5.6 Document in the README:
  - how to connect a session with `! npx openspec-stargaze connect`
  - the `wait` fallback
  - the token table from the design
  - that a session bypassing permission prompts holds inbox messages for approval
  - ignoring `openspec/.stargaze/requests/` in git
  - archiving from the dashboard

  Verify the README commands match the CLI help

## 6. Integration checks

- [x] 6.1 End to end on a fixture project with a real Claude Code session on Windows, short version (the user decided on 2026-12-18 that the full flow is tested in `add-dashboard-session` 7.1). Connect the session and send one explore question from the dashboard. Verify that it arrives in the session as a message, the agent follows the named workflow, and the dashboard shows it as sent. Then repeat one request with the `wait` fallback in a session that is not connected
- [x] 6.2 Archive a finished fixture change from the dashboard on Windows and on Linux (CI) and verify the specs are updated and the change is listed in history. CI installs the real `openspec` CLI (pinned, CI only) for `test/server/archive-real-cli.test.ts`, which archives through the dashboard endpoint and is skipped where the CLI is missing. Passed in CI on Ubuntu and Windows on 2026-12-18 (commit `df3a88a`, OpenSpec 2.3.0), after two flaky tests were fixed: the notification test's fake fetch, and review rounds written in the same millisecond. Then run `npm run lint`, `npm test`, `npm run size` and verify all pass within the existing budgets

## Workflow follow-up

- Archive this change with `openspec archive add-dashboard-actions` after review, before finishing `add-visual-design`.
- At the end of v1: `openspec init` from the dashboard (a welcome screen with a prominent button), as its own change.
