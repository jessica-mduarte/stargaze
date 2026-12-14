# Tasks

## 1. Project setup

- [x] 1.1 Initialize the `stargaze` npm package (TypeScript, ESM, Node ≥ 22, `bin: stargaze`) with folders `src/cli`, `src/core`, `src/server`, `web/`, and verify `npm run build` produces `dist/cli/index.js` and `node dist/cli/index.js --help` prints usage
- [x] 1.2 Add vitest, `@testing-library/preact`, ESLint, and Prettier with `npm test` / `npm run lint` scripts, and verify both pass on the empty skeleton
- [x] 1.3 Scaffold the Vite + Preact + wouter + Tailwind app in `web/` in TypeScript (`.tsx`, strict mode, type-checked in `npm run build`) building into `dist/web`, and verify the built `index.html` exists in `dist/web` and a deliberate type error fails the build
- [x] 1.4 Define the neutral theme in `web/src/theme/` (CSS variables for colors, semantic state colors, fonts, font sizes, spacing, radii, shadows) mapped into the Tailwind config, and add a lint check that fails on hard-coded colors outside the theme file; verify the check fails on a sample violation and passes on the skeleton
- [x] 1.5 Create fixture OpenSpec projects under `test/fixtures/` (empty root; spec-driven changes at each artifact stage; `skip_specs`; custom project schema; unknown schema; broken `.openspec.yaml`; archived changes with and without date prefix; nested capability spec; `store:` config) and verify they load in a placeholder test
- [x] 1.6 Add the size budget (`size-budget.json` allow-list of runtime dependencies, 40 KB gzip limit for `dist/web` JavaScript) and an `npm run size` check; verify it fails when an unlisted dependency is added or the limit is exceeded, and passes on the skeleton
- [x] 1.7 Add a GitHub Actions workflow running lint, test, size, and build on Ubuntu and Windows with Node 22, and verify it passes on the first push

## 2. OpenSpec reader (core)

- [x] 2.1 Implement OpenSpec root discovery (walk up for `openspec/` folder) and config loading with warning on invalid YAML; verify with unit tests for nested start dirs, no root, and broken config
- [x] 2.2 Implement change discovery for active and archived changes, parsing `YYYY-MM-DD-<name>` archive folders; verify tests for both archive name forms
- [x] 2.3 Implement schema resolution (`.openspec.yaml` → config → `spec-driven`; project, user-global, bundled lookup) with the bundled spec-driven definition; verify tests for default, custom, and unknown schema
- [x] 2.4 Implement artifact status (glob existence, `skipped`, `ready`, `blocked` with missing deps); verify tests covering each status against fixtures
- [x] 2.5 Implement the task parser using OpenSpec's checkbox rule plus in-progress markers, numeric ids, sections, nesting, and line numbers; verify tests including link exclusion, `[ x ]`, `[~]`, ordered-list bullets
- [x] 2.6 Compute per-section task progress (heading, completed/total, in-progress flag, unnamed leading section); verify unit tests for multiple sections, a finished section, and tasks before the first heading
- [x] 2.7 Implement change state derivation (planning / ready / in-progress / complete); verify unit tests for each state
- [x] 2.8 Implement spec parsing (purpose, requirements, scenarios) and delta parsing (ADDED / MODIFIED / REMOVED / RENAMED); verify tests for nested capabilities and each delta operation
- [x] 2.9 Assemble the project model (summary counts, specs with in-flight changes, per-item warnings) with no writes to the project; verify a test that snapshots the fixture tree before and after reading and finds it unchanged
- [x] 2.10 Add a parity test that runs `openspec list --json` on fixtures when the CLI is installed (skipped otherwise) and compares task totals; verify it passes locally with OpenSpec 2.3.x
- [x] 2.11 Document the supported OpenSpec file conventions and tested version range in `docs/openspec-compat.md`

## 3. Server, launch, and live updates

- [x] 3.1 Implement the `node:http` server with a small route table and `/api/health`, project, change, specs, history, and document endpoints, bound to `127.0.0.1`; verify with request tests for each endpoint
- [x] 3.2 Implement safe document serving (relative path, realpath containment, extension allow-list); verify tests rejecting `../` traversal, absolute paths, and symlinks escaping the root
- [x] 3.3 Implement session token injection and the `POST` guard (token header + same `Origin`); verify tests against a test-only POST route that foreign-origin and token-less requests get 403
- [x] 3.4 Implement the chokidar watcher with write settling, 300 ms coalescing, a single scope-mapping table, and incremental model refresh; verify an integration test that editing a fixture `tasks.md` emits one `change:<name>` event
- [x] 3.5 Implement `/api/events` SSE with keep-alive; verify a test client receives an invalidation after a file edit
- [x] 3.6 Implement the `stargaze [path]` command: root discovery, no-root message with non-zero exit, port scan from 4747, `--port`, `--no-open`, browser open, store notice; verify CLI tests for no-root (no files created), busy default port, and busy `--port`
- [x] 3.7 Implement the running-dashboard record (tmpdir, pid/port, health check reuse, stale cleanup) and Ctrl+C shutdown; verify tests for reuse, stale record after a killed process, and record removal on exit
- [x] 3.8 Write README quick start (`npx stargaze`, flags, that nothing is written to the project, privacy: no network calls) and verify each documented command runs as written against a fixture

## 4. Progress overview UI

- [x] 4.1 Build the app shell (wouter with hash location, basic nav, SSE-aware data hook that re-fetches on invalidation and on reconnect); verify a component test that a simulated event triggers a re-fetch
- [x] 4.2 Build the home page (summary, active change list with progress bars, current section name, artifact chips, filters, empty-state guidance, warnings); verify component tests for populated, filtered, and empty projects
- [x] 4.3 Build the change page (artifact pipeline with blocked reasons, tasks grouped by section with a progress bar per section and complete/current section marks, in-progress markers, current-task highlight, delta summary, document links); verify component tests for a blocked change and an in-progress change whose first section is complete
- [x] 4.4 Build the specs page (purpose, requirement counts, in-flight changes); verify a component test with the nested-capability fixture
- [x] 4.5 Build the history page and read-only archived change view; verify a component test lists archives newest first
- [x] 4.6 Manually verify live progress end to end: run the dashboard on a fixture copy, tick a task in an editor, and confirm the bar updates without reload

## 5. Document viewer

- [x] 5.1 Render markdown from `marked`'s lexer with our own token → Preact renderer (GFM elements, read-only checkboxes, raw HTML as text, source line range per block), plus the document list in schema order and heading TOC; verify component tests for headings, lists, task checkboxes, tables, code blocks, links, line ranges, and that `<script>` content renders as text
- [x] 5.2 Add spec structure highlighting for requirements, scenarios, and delta operation sections using the theme's semantic colors; verify a component test on a delta spec fixture
- [x] 5.3 Add live refresh preserving scroll by heading, raw-markdown toggle, and copy-relative-path; verify component tests for each

## 6. Integration checks

- [x] 6.1 Dogfood: run `stargaze` on this repository's own `openspec/` folder and on the OpenSpec repository's planning folder, and verify counts match `openspec list --json --all` and pages load without warnings for valid content
- [ ] 6.2 Verify `npm pack` contents (built CLI + web assets only) and that `npx file:<packed tarball>` starts the dashboard in a fresh folder on Windows and Linux

## Workflow follow-up

- Choose the final npm package name and publish a `0.x` pre-release.
- Archive this change with `openspec archive add-stargaze-dashboard` before applying `add-artifact-approvals`, `add-implementation-logs`, `add-change-groups`, or `add-visual-design`, which build on its code and specs.
