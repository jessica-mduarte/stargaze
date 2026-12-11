# Proposal

## Why

OpenSpec keeps every plan as plain files (`openspec/changes/<name>/…`), but the only way to see where things stand is to run `openspec list` / `openspec view` in a terminal or to ask the AI agent — which spends tokens just to report progress. Tools like spec-workflow-mcp show that a live web dashboard (progress, documents, approvals, implementation logs) makes spec-driven work much easier to follow, but it requires its own MCP server, its own folder format (`.spec-workflow/`), and agent tool calls for every status check, approval poll, and log entry.

Stargaze brings that dashboard experience to **stock OpenSpec projects** with three guiding rules:

1. **Instant setup** — one command (`npx stargaze`) inside any OpenSpec project; no config, no MCP registration, no project conversion.
2. **Near-zero token cost** — the dashboard reads and watches the files on disk itself; it never calls an LLM and never asks the agent to report status.
3. **Simple, flexible workflow** — it works with the standard OpenSpec flow (propose → apply → archive), with pre-existing projects and their archived history, and with revisiting features through new changes — no Stargaze-specific workflow to learn.

This change delivers the first usable slice: a live, read-only dashboard. It is kept small on purpose so it can be finished, archived, and then used to follow the remaining changes while they are built.

## What Changes

- New Node.js CLI package `stargaze` (this repository) that, run inside a project, finds the OpenSpec root, starts a local web server bound to `127.0.0.1`, and opens the dashboard in the browser. Running it again while a dashboard is already up for the same project just reopens the browser.
- A file-based OpenSpec reader that understands changes, artifact status (schema-driven, file-existence based, like OpenSpec itself), `tasks.md` checkbox progress, main specs, delta specs, and archived changes — without shelling out to the OpenSpec CLI or calling any AI.
- Live updates: a file watcher pushes changes to the open browser so the dashboard updates by itself while the agent works.
- **Progress overview** page: all active changes with artifact status and task progress bars, plus project totals, main specs, and archived history.
- **Section progress:** each `##` section of a change's `tasks.md` gets its own progress bar, and the current section is marked.
- **Document viewer**: rendered markdown for proposal, design, tasks, delta specs, and main specs.
- A neutral, functional look built on one central set of theme values (colors, fonts, spacing), so the final visual identity can be applied later without rewriting pages.
- Planned follow-up changes build on this one:
  - `add-artifact-approvals`: approve or request changes in the browser, `stargaze approval wait` for agents, and `stargaze init`.
  - `add-implementation-logs`: automatic per-task implementation records from task check-offs and git.
  - `add-change-groups`: groups of related changes (a milestone or roadmap) with combined progress and order.
  - `add-visual-design`: light/dark mode, logo, color palette, typography, layout, icons, and navigation.

## Capabilities

### New Capabilities
- `dashboard-launch`: The `stargaze` command — finding the OpenSpec root, starting/reusing the local server, port selection, opening the browser, localhost-only binding, and shutdown.
- `openspec-reader`: Reading an OpenSpec root from disk — changes, schema-driven artifact status, task progress, specs, archive — and watching it for changes to push live updates.
- `progress-overview`: The dashboard home and change pages that summarize project, change, section, artifact, and task progress, including archived history.
- `document-viewer`: Safe rendering and navigation of change artifacts, delta specs, and main specs.

### Modified Capabilities
<!-- None: this is a new project with no existing specs. -->

## Impact

- New TypeScript project in `C:\dev\stargaze`: CLI + local HTTP server (Node.js ≥ 22), and a prebuilt Preact frontend shipped inside the package.
- This change writes nothing into user projects: Stargaze only reads `openspec/`. Plan files, specs, and code are never modified.
- No dependency on the OpenSpec package API (its parsers are not exported); Stargaze re-implements the small, stable file conventions and must track OpenSpec format changes.
- **Lightweight impact:**
  - Runtime dependencies installed by `npx stargaze`: `chokidar` (~0.3 MB, 2 packages), `yaml` (~1.2 MB, 1 package) and `open` (~0.3 MB, 12 packages), about 1.8 MB and 15 packages in total. The HTTP server uses Node's built-in `node:http` instead of a framework.
  - Frontend, prebuilt and bundled (nothing installed by users): Preact + wouter (~8 KB gzip) and marked's lexer (~17 KB gzip) with our own renderer, plus Tailwind's generated CSS. Budget: 40 KB gzip of JavaScript.
  - Background work: file watching is event-driven and polls only while a file is being written; the SSE connection sends a small keep-alive. No timers otherwise.
  - Startup: one read of the `openspec/` tree.
  - A size check in CI keeps these numbers from growing without approval.
- Out of scope for this change: approvals, implementation logs, change groups, and the final visual identity (the follow-up changes above); multiple projects in one dashboard, OpenSpec stores (`--store`), editing plan files or ticking tasks from the browser, MCP server, VS Code extension, internationalization.
