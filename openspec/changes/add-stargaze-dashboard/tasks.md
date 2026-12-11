# Tasks

## 1. Project setup

- [ ] 1.1 Initialize the `stargaze` npm package (TypeScript, ESM, Node ≥ 22, `bin: stargaze`) with folders `src/cli`, `src/core`, `src/stargaze`, `src/server`, `web/`, and verify `npm run build` produces `dist/cli/index.js` and `node dist/cli/index.js --help` prints usage
- [ ] 1.2 Add vitest, ESLint, and Prettier with `npm test` / `npm run lint` scripts, and verify both pass on the empty skeleton
- [ ] 1.3 Scaffold the Vite + React + Tailwind app in `web/` building into `dist/web`, wired into `npm run build`, and verify the built `index.html` exists in `dist/web`
- [ ] 1.4 Create fixture OpenSpec projects under `test/fixtures/` (empty root; spec-driven changes at each artifact stage; `skip_specs`; custom project schema; unknown schema; broken `.openspec.yaml`; archived changes with and without date prefix; nested capability spec; `store:` config) and verify they load in a placeholder test
- [ ] 1.5 Add a GitHub Actions workflow running lint, test, and build on Ubuntu and Windows with Node 22, and verify it passes on the first push

## 2. OpenSpec reader (core)

- [ ] 2.1 Implement OpenSpec root discovery (walk up for `openspec/` folder) and config loading with warning on invalid YAML; verify with unit tests for nested start dirs, no root, and broken config
- [ ] 2.2 Implement change discovery for active and archived changes, parsing `YYYY-MM-DD-<name>` archive folders; verify tests for both archive name forms
- [ ] 2.3 Implement schema resolution (`.openspec.yaml` → config → `spec-driven`; project, user-global, bundled lookup) with the bundled spec-driven definition; verify tests for default, custom, and unknown schema
- [ ] 2.4 Implement artifact status (glob existence, `skipped`, `ready`, `blocked` with missing deps); verify tests covering each status against fixtures
- [ ] 2.5 Implement the task parser using OpenSpec's checkbox rule plus in-progress markers, numeric ids, sections, nesting, and line numbers; verify tests including link exclusion, `[ x ]`, `[~]`, ordered-list bullets
- [ ] 2.6 Implement change state derivation (planning / ready / in-progress / complete); verify unit tests for each state
- [ ] 2.7 Implement spec parsing (purpose, requirements, scenarios) and delta parsing (ADDED / MODIFIED / REMOVED / RENAMED); verify tests for nested capabilities and each delta operation
- [ ] 2.8 Assemble the project model (summary counts, specs with in-flight changes, per-item warnings) with no writes outside `.stargaze/`; verify a test that snapshots the fixture tree before and after reading and finds it unchanged
- [ ] 2.9 Add a parity test that runs `openspec list --json` on fixtures when the CLI is installed (skipped otherwise) and compares task totals; verify it passes locally with OpenSpec 2.3.x
- [ ] 2.10 Document the supported OpenSpec file conventions and tested version range in `docs/openspec-compat.md`

## 3. Server, launch, and live updates

- [ ] 3.1 Implement the Hono server with `/api/health`, project, change, specs, history, and document endpoints, bound to `127.0.0.1`; verify with request tests for each endpoint
- [ ] 3.2 Implement safe document serving (relative path, realpath containment, extension allow-list); verify tests rejecting `../` traversal, absolute paths, and symlinks escaping the root
- [ ] 3.3 Implement session token injection and `POST` guard (token header + same `Origin`); verify tests that foreign-origin and token-less POSTs get 403
- [ ] 3.4 Implement the chokidar watcher with write settling, 300 ms coalescing, scope mapping, and incremental model refresh; verify an integration test that editing a fixture `tasks.md` emits one `change:<name>` event
- [ ] 3.5 Implement `/api/events` SSE with keep-alive; verify a test client receives an invalidation after a file edit
- [ ] 3.6 Implement the `stargaze [path]` command: root discovery, no-root message with non-zero exit, port scan from 4747, `--port`, `--no-open`, browser open, store notice; verify CLI tests for no-root (no files created), busy default port, and busy `--port`
- [ ] 3.7 Implement the running-dashboard record (tmpdir, pid/port, health check reuse, stale cleanup) and Ctrl+C shutdown; verify tests for reuse, stale record after a killed process, and record removal on exit
- [ ] 3.8 Write README quick start (`npx stargaze`, flags, what gets written to disk, privacy: no network calls) and verify each documented command runs as written against a fixture

## 4. Progress overview UI

- [ ] 4.1 Build the app shell (HashRouter, nav, SSE-aware data hook that re-fetches on invalidation and on reconnect); verify a component test that a simulated event triggers a re-fetch
- [ ] 4.2 Build the home page (summary, active change list with progress bars, artifact chips, approval badge, filters, empty-state guidance, warnings); verify component tests for populated, filtered, and empty projects
- [ ] 4.3 Build the change page (artifact pipeline with blocked reasons, grouped tasks with in-progress markers, current-task highlight, delta summary, links); verify component tests for a blocked and an in-progress change
- [ ] 4.4 Build the specs page (purpose, requirement counts, in-flight changes); verify a component test with the nested-capability fixture
- [ ] 4.5 Build the history page and read-only archived change view; verify a component test lists archives newest first
- [ ] 4.6 Manually verify live progress end to end: run the dashboard on a fixture copy, tick a task in an editor, and confirm the bar updates without reload

## 5. Document viewer

- [ ] 5.1 Render markdown with react-markdown + remark-gfm (no raw HTML), read-only checkboxes, document list in schema order, and heading TOC; verify component tests including that `<script>` content renders as text
- [ ] 5.2 Add spec structure highlighting for requirements, scenarios, and delta operation sections; verify a component test on a delta spec fixture
- [ ] 5.3 Add live refresh preserving scroll by heading, raw-markdown toggle, and copy-relative-path; verify component tests for each

## 6. Artifact approvals

- [ ] 6.1 Implement the reviews store (one JSON file per round, atomic writes, LF-normalized sha256 snapshots, current-state and stale computation per scope); verify unit tests for change vs artifact scope, staleness after edit, and CRLF-only edits not being stale
- [ ] 6.2 Add review API endpoints (list, decide, comment) behind the POST guard, validating that changes-requested has a message or comment; verify request tests
- [ ] 6.3 Build the review panel in the document view: block-level comment anchors using source positions, approve / request changes, scope picker; verify component tests that a comment stores file, line range, and quote
- [ ] 6.4 Build the "changes since last review" diff view; verify a component test with a revised fixture document
- [ ] 6.5 Show pending/approved/stale/changes-requested badges on home and change pages, plus browser notification on new pending requests when permitted; verify component tests for each badge state
- [ ] 6.6 Implement `stargaze approval wait` (create or reuse pending request, fs.watch + poll fallback, exit codes 0/1/2/3, compact output, `--timeout`) and `stargaze approval status`; verify CLI tests for approved-while-waiting, changes-requested output format, timeout then resume without duplicate, already-approved immediate exit, and unknown change
- [ ] 6.7 Implement `stargaze init` (show text, confirm or `--yes`, comment-preserving YAML edit of `operations.apply.guidance`, idempotent marker); verify tests that existing comments survive, second run changes nothing, and the result parses
- [ ] 6.8 Verify review history survives archiving by running `openspec archive` on a fixture copy with reviews and checking the archived change page shows them
- [ ] 6.9 Document the approval workflow and agent exit codes in `docs/approvals.md`, and verify the documented guidance text matches what `stargaze init` writes

## 7. Implementation logs

- [ ] 7.1 Implement the log store (append-only `log.jsonl`, corrupt-line tolerance); verify unit tests including a corrupted line
- [ ] 7.2 Implement git checkpoints with a temporary index copy and `write-tree`, plus numstat/name-status diffing excluding `openspec/`; verify tests on a temp repo that stats are correct for modified, new untracked, deleted, and renamed files and that `git status`, `git stash list`, and `git log` are unchanged afterwards
- [ ] 7.3 Detect unchecked→checked transitions from the reader and write `task-complete` entries with stats (shared-save handling, reopened tasks); verify integration tests for single, multiple-in-one-save, and uncheck cases
- [ ] 7.4 Implement startup reconciliation entries and the no-git fallback; verify tests for both
- [ ] 7.5 Implement `stargaze log <change> <task> "<note>"` with one-line output; verify a CLI test
- [ ] 7.6 Build the change log timeline and project-wide searchable logs page (text over task, notes, file paths; change filter; reconciled/reopened labels); verify component tests including a file-path search
- [ ] 7.7 Document implementation logs (what is captured, git requirements, keeping the dashboard open during apply, gitignoring `.stargaze/` if unwanted) in `docs/logs.md`

## 8. Integration checks

- [ ] 8.1 Dogfood: run `stargaze` on this repository's own `openspec/` folder and on the OpenSpec repository's planning folder, and verify counts match `openspec list --json --all` and pages load without warnings for valid content
- [ ] 8.2 Run a full agent loop on a sample project (propose → `approval wait` → request changes → revise → approve → apply with task check-offs) and verify the dashboard shows the review history, live progress, and per-task log entries with git stats
- [ ] 8.3 Verify `npm pack` contents (built CLI + web assets only) and that `npx <packed tarball>` starts the dashboard in a fresh folder on Windows and Linux

## Workflow follow-up

- Choose the final npm package name and publish a `0.x` pre-release.
- Archive this change after review with `openspec archive add-stargaze-dashboard`.
