# Proposal

## Why

OpenSpec keeps every plan as plain files (`openspec/changes/<name>/…`), but the only way to see where things stand is to run `openspec list` / `openspec view` in a terminal or to ask the AI agent — which spends tokens just to report progress. Tools like spec-workflow-mcp show that a live web dashboard (progress, documents, approvals, implementation logs) makes spec-driven work much easier to follow, but it requires its own MCP server, its own folder format (`.spec-workflow/`), and agent tool calls for every status check, approval poll, and log entry.

Stargaze brings that dashboard experience to **stock OpenSpec projects** with three guiding rules:

1. **Instant setup** — one command (`npx stargaze`) inside any OpenSpec project; no config, no MCP registration, no project conversion.
2. **Near-zero token cost** — the dashboard reads and watches the files on disk itself; it never calls an LLM and never asks the agent to report status. The agent only touches Stargaze at an optional approval gate, via one blocking command with compact output.
3. **Simple, flexible workflow** — it works with the standard OpenSpec flow (propose → apply → archive), with pre-existing projects and their archived history, and with revisiting features through new changes — no Stargaze-specific workflow to learn.

## What Changes

- New Node.js CLI package `stargaze` (this repository) that, run inside a project, finds the OpenSpec root, starts a local web server bound to `127.0.0.1`, and opens the dashboard in the browser. Running it again while a dashboard is already up for the same project just reopens the browser.
- A file-based OpenSpec reader that understands changes, artifact status (schema-driven, file-existence based, like OpenSpec itself), `tasks.md` checkbox progress, main specs, delta specs, and archived changes — without shelling out to the OpenSpec CLI or calling any AI.
- Live updates: a file watcher pushes changes to the open browser so the dashboard updates by itself while the agent works.
- **Progress overview** page: all active changes with artifact status and task progress bars, plus project totals, main specs, and archived history.
- **Document viewer**: rendered markdown for proposal, design, tasks, delta specs, and main specs.
- **Artifact approvals**: approve / request changes / comment on a change's artifacts from the browser; decisions are stored as small files inside the change folder (so they are versioned and archived with it); approvals go stale automatically when the reviewed file changes. Agents wait for a decision with a single blocking command (`stargaze approval wait`) instead of repeated polling.
- **Implementation logs**: when a task checkbox turns `[x]` while the dashboard runs, Stargaze records an entry automatically with the files and line counts changed since the previous entry (via git, without touching the user's index or history). No agent tool call is needed; an optional one-line note command exists.
- Optional `stargaze init` that adds a short approval-gate instruction to `openspec/config.yaml` so OpenSpec's own agent instructions tell the agent when to wait for approval — no new skills or MCP servers required.

## Capabilities

### New Capabilities
- `dashboard-launch`: The `stargaze` command — finding the OpenSpec root, starting/reusing the local server, port selection, opening the browser, localhost-only binding, and the optional `init` setup.
- `openspec-reader`: Reading an OpenSpec root from disk — changes, schema-driven artifact status, task progress, specs, archive — and watching it for changes to push live updates.
- `progress-overview`: The dashboard home and change pages that summarize project, change, artifact, and task progress, including archived history.
- `document-viewer`: Safe rendering and navigation of change artifacts, delta specs, and main specs.
- `artifact-approvals`: Review decisions and comments on change artifacts, their on-disk storage, staleness on edit, and the agent-facing wait/status commands.
- `implementation-logs`: Automatic per-task implementation records derived from task completion and git working-tree changes, plus viewing and searching them.

### Modified Capabilities
<!-- None: this is a new project with no existing specs. -->

## Impact

- New TypeScript project in `C:\dev\stargaze`: CLI + local HTTP server (Node.js ≥ 22), and a prebuilt React frontend shipped inside the package.
- Writes into user projects are limited to a `.stargaze/` folder inside individual change directories (approvals and logs) and, only when the user runs `stargaze init`, a guidance entry in `openspec/config.yaml`. Plan files, specs, and code are never modified.
- No dependency on the OpenSpec package API (its parsers are not exported); Stargaze re-implements the small, stable file conventions and must track OpenSpec format changes.
- Optional runtime dependency on `git` for implementation-log statistics; without git, logs are recorded without file statistics.
- Out of scope for this change: multiple projects in one dashboard, OpenSpec stores (`--store`), editing plan files or ticking tasks from the browser, MCP server, VS Code extension, internationalization.
