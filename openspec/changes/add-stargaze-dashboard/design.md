# Design

## Context

- This is a new project. The proposal explains the motivation; the six delta specs under `specs/` define the required behavior.
- The OpenSpec CLI (v2.3.x) keeps all state in plain files:
  - `openspec/config.yaml`
  - `openspec/changes/<name>/` with `.openspec.yaml`, artifacts and `specs/**/spec.md` deltas
  - `openspec/changes/archive/YYYY-MM-DD-<name>/`
  - `openspec/specs/<capability>/spec.md`
  - project-local schemas in `openspec/schemas/<name>/schema.yaml`
- OpenSpec computes status in ways that are simple to copy:
  - Artifact status depends only on whether the files exist: an artifact is `done` if its `generates` path or glob matches any file.
  - Task progress comes from one regex over the tracked tasks file (`src/utils/task-progress.ts`): any single-character checkbox counts as a task, and only `x`/`X` counts as done.
- The OpenSpec npm package does not export its parsers or its artifact-graph code, and `exports` blocks deep imports. Stargaze can therefore either shell out to `openspec … --json` or re-implement these rules.
- `openspec archive` moves the whole change directory (rename, or recursive copy as a fallback, `src/core/archive.ts`). Any dotfolder inside a change, such as `.stargaze/`, is archived along with it.
- spec-workflow-mcp is the reference for features, not code (it is GPL-3.0; Stargaze is written from scratch):
  - Fastify, WebSocket and chokidar backend; React, Vite and Tailwind frontend
  - Approvals stored as JSON with snapshots
  - Implementation logs written by an agent tool call
  - The agent polls approval status through MCP calls
- Stargaze keeps the user-facing ideas and replaces every agent-driven step with work done from files or git (see Decisions).

## Goals / Non-Goals

**Goals:**
- Startup with no configuration: `npx stargaze` brings up the dashboard in a few seconds, with nothing to install beyond Node.js.
- Status and progress match `openspec list` / `openspec status` exactly for spec-driven and project-local schemas.
- No AI involvement in reading or showing data. The only interaction with an agent is the optional `approval wait` / `log` commands, and their output is kept small.
- A small codebase that a newcomer can follow: one package, clear folders, few dependencies.

**Non-Goals:**
- More than one project per dashboard, a global project registry, or OpenSpec stores.
- Editing plan files, ticking tasks or creating changes from the browser. Plan files are changed only by OpenSpec, the agent or the user.
- An MCP server, a VS Code extension, i18n, or authentication beyond binding to localhost with a session token.
- A Kanban board, steering documents or scheduled jobs.

## Decisions

### D1. Standalone package; read the files instead of calling the OpenSpec CLI
Stargaze re-implements the small file rules (task regex, glob existence, schema resolution, heading parsing) in `src/core/`.
- **Alternative: shell out to `openspec status --json` for each change.** Exact by construction, but each call spawns a process (about 300ms or more). It needs the CLI installed in a compatible version and is too slow to run on every file event.
- **Mitigation for drift:** a parity test runs `openspec list --json` against fixture projects (when the CLI is available) and compares the counts.
- The built-in `spec-driven` schema is bundled as data; project-local schemas are read from disk.
- Global user schemas (`%LOCALAPPDATA%\openspec\schemas` / `$XDG_DATA_HOME`) are also searched, because they are cheap to support. Schemas found nowhere get status "unknown".

### D2. Runtime and layout
- **Runtime:** Node.js ≥ 22, the same range OpenSpec users already have. TypeScript, compiled with `tsc`. The frontend is built with Vite.
- **One npm package:**
  - `src/cli/` – argument parsing and the commands `stargaze [path]`, `init`, `approval wait|status` and `log`
  - `src/core/` – pure reader: root discovery, schema, artifacts, tasks, specs, archive
  - `src/stargaze/` – reviews store, implementation log store and git checkpoints
  - `src/server/` – HTTP API, SSE and static files
  - `web/` – React app, built into `dist/web` and shipped prebuilt, so users never build anything
- **Package name:** published as `stargaze` if that name is available on npm, otherwise under a scoped name. The `bin` command is `stargaze` either way.
- **Updates:** users get them through `npx stargaze@latest`. Stargaze makes no network calls of its own: no update check and no telemetry.

### D3. HTTP server: Hono on `@hono/node-server`, live updates over Server-Sent Events
- **Why Hono:** small, typed and with few dependencies.
- **Why SSE (`GET /api/events`):** updates only flow from server to browser, and decisions go through ordinary `POST`s. SSE reconnects natively and needs no WebSocket library.
- **Event protocol:** events are invalidations, `{type: "changed", scopes: ["change:add-login", "specs", "reviews:add-login", ...]}`. The client then re-fetches the affected REST resources.
- **Reconnects:** on reconnect the client re-fetches everything, which satisfies the "no missed update" scenario.
- **Alternative: push full state over WebSocket**, as spec-workflow-mcp does. That needs more code and a larger payload on every save.

### D4. Watching: chokidar on `openspec/`
- **Write settling:** chokidar's `awaitWriteFinish` waits for files to settle, at about 200ms.
- **Coalescing:** events are batched over a 300ms window.
- **Mapping events to scopes:**
  - `changes/<name>/**` → `change:<name>`
  - `changes/<name>/.stargaze/reviews/**` → `reviews:<name>`
  - `changes/<name>/.stargaze/log.jsonl` → `log:<name>`
  - `specs/**` → `specs`
  - `changes/archive/**` → `history`
  - `config.yaml` / `schemas/**` → everything
- **Caching:** the reader keeps an in-memory model and re-reads only the affected change.
- **Alternative: `fs.watch` with `recursive`.** Its behavior differs across platforms (Linux support is newer, and editors save in different ways); chokidar is battle-tested.

### D5. Security
- **Binding:** listen on `127.0.0.1` only.
- **Session token:** a random token is created at startup and injected into `index.html` through a `<meta>` tag. Every `POST` must send it in the `X-Stargaze-Token` header and carry an `Origin` that equals the server's own origin; otherwise the request gets 403.
- **Document paths:** requests use a path relative to the OpenSpec root. The server resolves the real path (`realpath`) and rejects anything outside the root, or anything not ending in `.md` / `.yaml` / `.json` under the expected folders.
- **Markdown:** rendered with `react-markdown` + `remark-gfm` **without** `rehype-raw`, so raw HTML is shown as inert text and never runs. No `dangerouslySetInnerHTML`.
- **CSP header:** `default-src 'self'`.

### D6. Launch and reuse
- **Running record:** kept at `<os.tmpdir()>/stargaze/<sha1(realpath(root))>.json` with `{pid, port, startedAt}`. It is written after the server starts listening and removed on SIGINT/SIGTERM or exit.
- **Reuse check:** when launched, Stargaze checks that the recorded process is alive and that `GET /api/health` returns the same root. If so, it opens that URL; if not, it starts fresh.
- **Port:** the default is 4747. Stargaze scans up to +20 ports. With `--port`, the port is used exactly or the command fails.
- **Browser:** opened with the `open` package, unless `--no-open` is given.
- **Store notice:** if `config.yaml` has `store:`, a banner notice is shown (spec `dashboard-launch`).

### D7. Reviews: one JSON file per review round in `<change>/.stargaze/reviews/`
- **File:** `<isoTimestamp>-<shortId>.json` with these fields:
  - `{id, scope: {type: "change"|"artifact", artifact?}, status: "pending"|"approved"|"changes-requested"`
  - `requestedBy: "agent"|"user", requestedAt, decidedAt?, message?`
  - `comments: [{file, startLine, endLine, quote, text}]`
  - `files: [{path, sha256, content}]`, a snapshot taken when the decision is made
- **Writes:** atomic (write `*.tmp`, then rename). One file per round keeps history append-only and easy to read in git diffs.
- **Agent request:** creates a `pending` file (or reuses the latest pending one with the same scope). Deciding rewrites that same file. A decision made with no request present creates a new file directly.
- **Current state of a scope:** the newest file covering that scope. An `approved` state is `stale` if any covered file's current hash differs.
- **Hashing:** line endings are normalized to LF first, so git `autocrlf` checkouts do not make approvals look stale.
- **Diff view:** uses the `content` snapshot of the latest decided round and the `diff` package in the browser.
- **Anchored comments:** `react-markdown` exposes each block's source position (`node.position`), so a comment button on each rendered block can record its line range and quote.
- **Alternative: store everything in one `reviews.json`.** It merges badly when people work on branches.

### D8. `stargaze approval wait` works without the server
- **Waiting:** the CLI resolves the root and the change, ensures a pending request exists, then waits on `fs.watch` of the reviews folder with a 2-second stat poll as a fallback (cheap, local, no tokens).
- **Exit codes:** `0` approved (and not stale), `3` changes requested, `2` timeout (default 5 minutes, set with `--timeout 90s|10m`), `1` error.
- **Output:** plain text. Approved prints one line. Changes requested prints a header line, the message, and one line per comment: `path:line — "quote" — text`.
- **Why not wait for an hour:** agent shells often kill commands after 2–10 minutes. The recommended guidance therefore uses a short timeout and loops on exit code 2; each extra loop costs one short line of output.
- **Status:** `approval status` prints `<change>: <state>[ (stale: file, …)]`.

### D9. `stargaze init` writes agent guidance into OpenSpec's own config
- **What it adds:** one marked entry under `operations.apply.guidance` in `openspec/config.yaml`. OpenSpec already passes this guidance to agents in its apply workflow, so no new skill, MCP server or token-heavy instructions are needed. The entry:
  > `[stargaze] Before implementing, run "npx stargaze approval wait <change> --timeout 90s". Exit 0: proceed. Exit 2: still waiting — run it again. Exit 3: revise the plan using the printed comments, then run it again.`
- **Editing:** uses the `yaml` package's Document API, so the user's comments and ordering are kept. The `[stargaze]` marker makes `init` idempotent.
- **Confirmation:** the exact text is printed before writing, and `--yes` skips the prompt.
- **Alternative: a custom OpenSpec skill.** It would need per-tool installation and maintenance, which breaks the "easy setup" rule.

### D10. Implementation logs from task-checkbox transitions plus git checkpoints
- **Detecting completions:** the reader already parses tasks on each change event. Stargaze keeps the previous parse per change and spots transitions from unchecked to `x`. Each task's identity is its numeric id when present, otherwise its normalized text.
- **Git checkpoint** (only if `git rev-parse --is-inside-work-tree` succeeds; the user's index is never touched):
  1. Copy `.git/index` to a temporary file, which reuses the stat cache so large repos stay fast.
  2. Run `git add -A -- . ":(exclude)openspec"` with `GIT_INDEX_FILE` pointing at the temporary file.
  3. Run `git write-tree` to get a tree id, then delete the temporary index.
- **Per-entry statistics:** `git diff-tree -r -M --numstat` plus `--name-status` between the previous checkpoint and the new one. The first checkpoint is taken when the dashboard starts.
  - The trees exist only as loose git objects (no refs, stash or commits). They are needed only during the session, and the statistics are copied into the log at once.
- **Storage:** append-only `<change>/.stargaze/log.jsonl` with these fields:
  - `{v:1, type: "task-complete"|"reconciled"|"note", taskId?, taskText, section, at`
  - `files?: [{path, status, added, removed}], totals?, sharedWith?, note?}`
- **Catching up on missed completions:** at startup, each completed task with no entry gets a `reconciled` entry.
- **Notes:** `stargaze log` appends a `note` line. The UI merges a note into the latest entry for that task.
- **Alternative: an agent tool call that writes the log**, as spec-workflow-mcp does. It costs tokens on every task, which is exactly what this project avoids.
- **Alternative: parse `git log`.** That only works if the agent commits after each task, which many workflows do not.

### D11. Frontend
- **Stack:** React 18, Vite, Tailwind and react-router with a HashRouter.
- **Pages:**
  - Home (summary and active changes)
  - Change (pipeline, tasks, deltas, links)
  - Document (viewer, table of contents, raw view, review panel, diff)
  - Specs
  - History
  - Logs
- **Data fetching:** one small fetch hook that subscribes to SSE scopes. No global state library.
- **Notifications:** the browser Notification API, used only after the user grants permission.

## Risks / Trade-offs

- [OpenSpec changes its file format or its task rules] → Rules are isolated in `src/core/`. A parity test runs against the OpenSpec CLI. The OpenSpec version range that was tested is documented, and readers show warnings instead of crashing.
- [Completions made while the dashboard is closed have no statistics] → They get `reconciled` entries, labeled clearly. The README says to keep the dashboard open during apply sessions.
- [Several tasks checked in one save share one checkpoint] → The statistics go on the first task and the others are marked `sharedWith`. The UI makes this visible instead of guessing.
- [Loose git objects are created by checkpoints] → They are unreachable and removed by normal `git gc`. This is documented. Stargaze never creates refs or commits.
- [Agent shells kill long-running commands] → The default timeout is 5 minutes, the guidance uses 90 seconds, and the wait resumes on the existing pending request.
- [`.stargaze/` folders show up in the user's git status] → This is intended, so review history is versioned. The README explains how to gitignore them if unwanted.
- [The npm name `stargaze` is taken] → Publish under a scope. The bin and the docs stay `stargaze`.
- [Windows path and line-ending quirks] → Paths are normalized to POSIX inside the API, hashes use LF-normalized content, and CI covers Windows.

## Migration Plan

This is a new tool, so nothing needs migrating. Rollout steps:
1. Publish a `0.x` pre-release and run it against this repository's own `openspec/` folder (dogfooding) and against the OpenSpec repo's planning folder, which is large with many archived changes.
2. Publish `1.0` once the parity test passes on both.

To remove Stargaze from a project, delete the `[stargaze]` guidance line and optionally the `.stargaze/` folders. OpenSpec is unaffected either way.

## Open Questions

- The final npm package name (`stargaze` or a scoped name), which depends on npm availability at publish time.
- Whether to add a light/dark theme toggle or just follow the OS setting (the default is to follow the OS).
