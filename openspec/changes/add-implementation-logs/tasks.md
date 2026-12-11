# Tasks

## 1. Log capture

- [ ] 1.1 Implement the log store in `src/stargaze/logs.ts` (append-only `log.jsonl`, corrupt-line tolerance); verify unit tests including a corrupted line
- [ ] 1.2 Implement git checkpoints with a temporary index copy and `write-tree`, plus numstat/name-status diffing excluding `openspec/`; verify tests on a temp repo that stats are correct for modified, new untracked, deleted, and renamed files and that `git status`, `git stash list`, and `git log` are unchanged afterwards
- [ ] 1.3 Detect unchecked→checked transitions from the reader and write `task-complete` entries with stats (shared-save handling, reopened tasks); verify integration tests for single, multiple-in-one-save, and uncheck cases
- [ ] 1.4 Implement startup reconciliation entries, the no-git fallback, and the startup checkpoint running after the server is listening; verify tests for both and that the dashboard URL is printed before the startup checkpoint finishes
- [ ] 1.5 Add the `log:<name>` row to the watcher scope table and the log endpoints (per change and project-wide search); verify request tests and an integration test that appending an entry emits one `log:<name>` event

## 2. Agent note command

- [ ] 2.1 Implement `stargaze log <change> <task> "<note>"` with one-line output; verify a CLI test

## 3. Log views

- [ ] 3.1 Build the change log timeline (grouped by task, totals, reconciled/reopened/shared labels) and its link from the change page; verify component tests for each label
- [ ] 3.2 Build the project-wide searchable logs page (text over task, notes, file paths; change filter) and its navigation entry; verify component tests including a file-path search
- [ ] 3.3 Show archived change logs read-only; verify a component test with an archived fixture that has a log
- [ ] 3.4 Document implementation logs (what is captured, git requirements, keeping the dashboard open during apply, gitignoring `.stargaze/` if unwanted) in `docs/logs.md` and a README section, and verify the documented `stargaze log` command runs as written

## 4. Integration checks

- [ ] 4.1 Run an apply session on a sample git project with the dashboard open (agent edits code and checks off tasks one by one, then two at once) and verify per-task entries with correct git stats, a shared-stats entry, and unchanged `git status` / `git log`

## Workflow follow-up

- Archive this change with `openspec archive add-implementation-logs` after review.
