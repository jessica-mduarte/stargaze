# Design

## Context

- This is a new project. The proposal explains the motivation; the four delta specs under `specs/` define the required behavior.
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
- spec-workflow-mcp is the reference for features, not code (it is GPL-3.0; Stargaze is written from scratch):
  - Fastify, WebSocket and chokidar backend; React, Vite and Tailwind frontend
  - Approvals stored as JSON with snapshots
  - Implementation logs written by an agent tool call
  - The agent polls approval status through MCP calls
- Stargaze keeps the user-facing ideas and replaces every agent-driven step with work done from files or git. Approvals, logs, change groups and the final visual design are planned in the follow-up changes `add-artifact-approvals`, `add-implementation-logs`, `add-change-groups` and `add-visual-design`.

## Goals / Non-Goals

**Goals:**
- Startup with no configuration: `npx stargaze` brings up the dashboard in a few seconds, with nothing to install beyond Node.js.
- Status and progress match `openspec list` / `openspec status` exactly for spec-driven and project-local schemas.
- No AI involvement in reading or showing data. This change has no agent-facing commands at all.
- A small codebase that a newcomer can follow: one package, clear folders, few dependencies.
- A foundation the follow-up changes can extend without rework: a POST guard, watcher scopes, and central theme values.

**Non-Goals:**
- More than one project per dashboard, a global project registry, or OpenSpec stores.
- Editing plan files, ticking tasks or creating changes from the browser. Plan files are changed only by OpenSpec, the agent or the user.
- An MCP server, a VS Code extension, i18n, or authentication beyond binding to localhost with a session token.
- A Kanban board, steering documents or scheduled jobs.
- A finished visual identity (dark mode, logo, final palette and fonts): see `add-visual-design`.

## Decisions

### D1. Standalone package; read the files instead of calling the OpenSpec CLI
Stargaze re-implements the small file rules (task regex, glob existence, schema resolution, heading parsing) in `src/core/`.
- **Alternative: shell out to `openspec status --json` for each change.** Exact by construction, but each call spawns a process (about 300ms or more). It needs the CLI installed in a compatible version and is too slow to run on every file event.
- **Mitigation for drift:** a parity test runs `openspec list --json` against fixture projects (when the CLI is available) and compares the counts.
- The built-in `spec-driven` schema is bundled as data; project-local schemas are read from disk.
- Global user schemas (`%LOCALAPPDATA%\openspec\schemas` / `$XDG_DATA_HOME`) are also searched, because they are cheap to support. Schemas found nowhere get status "unknown".

### D2. Runtime and layout
- **Runtime:** Node.js ≥ 22, the same range OpenSpec users already have.
- **Language:** all source is TypeScript in strict mode, with no hand-written `.js` files: `.ts` for the CLI, reader and server (compiled with `tsc`) and `.tsx` for the frontend (compiled by Vite). Only the compiled JavaScript is published; size budgets measure that output.
- **One npm package:**
  - `src/cli/` – argument parsing and the command `stargaze [path]` (the follow-up changes add `init`, `approval wait|status` and `log`)
  - `src/core/` – pure reader: root discovery, schema, artifacts, tasks, specs, archive
  - `src/server/` – HTTP API, SSE and static files
  - `web/` – Preact app, built into `dist/web` and shipped prebuilt, so users never install or build anything
  - `src/stargaze/` (reviews and log stores) is created by the follow-up changes, not here.
- **Package name:** published as `stargaze` if that name is available on npm, otherwise under a scoped name. The `bin` command is `stargaze` either way.
- **Updates:** users get them through `npx stargaze@latest`. Stargaze makes no network calls of its own: no update check and no telemetry.

### D3. HTTP server: Node's built-in `node:http`, live updates over Server-Sent Events
- **Why `node:http`:** the API is small (a few `GET` routes, SSE and static files; the follow-up changes add three `POST`s), so a route table of about 60 lines covers it with no dependency.
- **Alternative: Hono on `@hono/node-server`.** Typed and pleasant, but adds about 1.5 MB and 2 packages to every install.
- **Why SSE (`GET /api/events`):** updates only flow from server to browser, and decisions go through ordinary `POST`s. SSE reconnects natively and needs no WebSocket library.
- **Event protocol:** events are invalidations, `{type: "changed", scopes: ["change:add-login", "specs", ...]}`. The client then re-fetches the affected REST resources.
- **Reconnects:** on reconnect the client re-fetches everything, which satisfies the "no missed update" scenario.
- **Alternative: push full state over WebSocket**, as spec-workflow-mcp does. That needs more code and a larger payload on every save.

### D4. Watching: chokidar on `openspec/`
- **Write settling:** chokidar's `awaitWriteFinish` waits for files to settle, at about 200ms.
- **Coalescing:** events are batched over a 300ms window.
- **Mapping events to scopes:**
  - `changes/<name>/**` → `change:<name>`
  - `specs/**` → `specs`
  - `changes/archive/**` → `history`
  - `config.yaml` / `schemas/**` → everything
  - The mapping is a single table, so the follow-up changes can add finer scopes (`reviews:<name>`, `log:<name>`) for `.stargaze/` files.
- **Caching:** the reader keeps an in-memory model and re-reads only the affected change.
- **Alternative: `fs.watch` with `recursive`.** Its behavior differs across platforms (Linux support is newer, and editors save in different ways); chokidar is battle-tested.

### D5. Security
- **Binding:** listen on `127.0.0.1` only.
- **Host check:** every request must carry `Host: 127.0.0.1:<port>` or `localhost:<port>`; otherwise it gets 403. This blocks DNS rebinding, where a foreign domain is pointed at `127.0.0.1` to read the dashboard's `GET` routes.
- **Session token:** a random token is created at startup and injected into `index.html` through a `<meta>` tag. Every `POST` must send it in the `X-Stargaze-Token` header and carry an `Origin` that equals the server's own origin; otherwise the request gets 403.
- **No state-changing endpoints yet:** this change only reads. The POST guard is built and tested now (against a test-only route) so `add-artifact-approvals` starts from a secure base.
- **Document paths:** requests use a path relative to the OpenSpec root. The server resolves the real path (`realpath`) and rejects anything outside the root, or anything not ending in `.md` / `.yaml` / `.json` under the expected folders.
- **Markdown:** parsed with `marked`'s lexer (GFM) and rendered by our own token → Preact renderer. Raw HTML tokens are shown as inert text and never run. No `dangerouslySetInnerHTML`.
- **CSP header:** `default-src 'self'`.

### D6. Launch and reuse
- **Running record:** kept at `<os.tmpdir()>/stargaze/<sha1(realpath(root))>.json` with `{pid, port, startedAt}`. It is written after the server starts listening and removed on SIGINT/SIGTERM or exit.
- **Reuse check:** when launched, Stargaze checks that the recorded process is alive and that `GET /api/health` returns the same root. If so, it opens that URL; if not, it starts fresh.
- **Port:** the default is 4747. Stargaze scans up to +20 ports. With `--port`, the port is used exactly or the command fails.
- **Browser:** opened with the `open` package, unless `--no-open` is given.
- **Store notice:** if `config.yaml` has `store:`, a banner notice is shown (spec `dashboard-launch`).

### D7. Frontend
- **Stack:** Preact, wouter with hash-based location, Vite, and Tailwind (build time only: it emits plain CSS).
- **Why Preact:** the same component, hooks and JSX model as React at about 5 KB gzip instead of about 67 KB. Users never notice the difference except a smaller download. Component tests use `@testing-library/preact`.
- **Markdown renderer:** about 150 lines that walk `marked` tokens and create Preact elements for headings, paragraphs, lists, task checkboxes, tables, code blocks, links, emphasis and block quotes. Each block records its source line range (computed from the tokens' raw text), which the approvals change uses for anchored comments.
- **Alternative: `react-markdown` + `remark-gfm`.** Ready-made with source positions, but about 49 KB gzip against about 17 KB for `marked`.
- **Pages:**
  - Home (summary and active changes)
  - Change (pipeline, tasks with per-section progress, deltas, links)
  - Document (viewer, table of contents, raw view)
  - Specs
  - History
- **Data fetching:** one small fetch hook that subscribes to SSE scopes. No global state library.

### D8. Neutral look on central theme values
- **One theme file** (`web/src/theme/`) defines CSS variables for colors, font families, font sizes, spacing, radii and shadows. The Tailwind config maps its utilities to those variables, so components write `bg-surface` or `text-muted`, never `bg-blue-500` or `#3b82f6`.
- **Semantic names:** besides base colors, the theme names meanings (`surface`, `text`, `muted`, `border`, `accent`, and one token per state such as `state-in-progress`, `artifact-blocked`, `delta-added`). Badges and chips read their color from these.
- **Placeholder values:** a single light, neutral theme (system font stack, gray scale, one accent). `add-visual-design` replaces the values and adds dark mode without touching page code.
- **Enforcement:** a lint check fails on hard-coded colors (hex/rgb values or Tailwind palette classes) outside the theme file.
- **Alternative: style freely now and redesign later.** Faster for the first pages, but every page would need to be revisited for the visual design.

### D9. Size budget
- **Runtime dependencies:** an allow-list file (`size-budget.json`) names the approved runtime dependencies; CI fails if `package.json` dependencies differ from it. Adding one means updating the file, which makes the approval visible in review.
- **Frontend:** CI fails if the gzipped JavaScript in `dist/web` exceeds 40 KB.
- **Measured on 2026-12-11:** `chokidar` 0.3 MB (2 packages), `yaml` 1.2 MB (1), `open` 0.3 MB (12); Preact + wouter 8 KB gzip, `marked` lexer 17 KB gzip.

## Risks / Trade-offs

- [OpenSpec changes its file format or its task rules] → Rules are isolated in `src/core/`. A parity test runs against the OpenSpec CLI. The OpenSpec version range that was tested is documented, and readers show warnings instead of crashing.
- [The npm name `stargaze` is taken] → Publish under a scope. The bin and the docs stay `stargaze`.
- [Windows path and line-ending quirks] → Paths are normalized to POSIX inside the API and CI covers Windows.
- [Our markdown renderer misses GFM cases that react-markdown would handle] → Fixture tests cover every element the plans use; unknown tokens fall back to their raw text.
- [Our route table has bugs a framework would have avoided] → Request tests cover every route, method and error status.
- [The final visual design still forces changes to page structure] → Colors, fonts and spacing come from the theme (D8), so most of the restyle is changing values; layout and navigation are expected to change and are owned by `add-visual-design`.

## Migration Plan

This is a new tool, so nothing needs migrating. Rollout steps:
1. Publish a `0.x` pre-release and run it against this repository's own `openspec/` folder (dogfooding) and against the OpenSpec repo's planning folder, which is large with many archived changes.
2. Publish `1.0` once the parity test passes on both and the follow-up changes are done.

This change writes nothing into user projects, so removing Stargaze is just stopping it.

## Open Questions

- The final npm package name (`stargaze` or a scoped name), which depends on npm availability at publish time.
