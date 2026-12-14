# Design

## Context

- Builds on `add-stargaze-dashboard`: the reader already parses each change's tasks (id, text, section, state) on every change event, and the watcher has a single scope table that feeds SSE invalidations.
- OpenSpec counts only `x`/`X` as done; Stargaze uses the same rule for completions.
- Many agent workflows do not commit after each task, so `git log` alone cannot attribute work to tasks.
- `openspec archive` moves the whole change directory, including `.stargaze/`.

## Goals / Non-Goals

**Goals:**
- Zero agent tokens: logs come from file changes the agent makes anyway.
- Never change the user's git state.
- Honest records: when statistics are shared or missing, say so instead of guessing.

**Non-Goals:**
- Attributing each changed line to a task when several tasks are checked in one save.
- Showing full diffs or file contents in the log (paths and line counts only).
- Recording work done outside a git work tree with statistics.

## Decisions

### D1. Completions from task-checkbox transitions
- The log service keeps the previous parse per change and spots transitions from unchecked to `x`. Each task's identity is its numeric id when present, otherwise its normalized text.
- Several completions in one coalesced update share one checkpoint: statistics go on the first task, the others get `sharedWith`.
- A task going back to unchecked writes nothing; the view marks its entries "reopened".
- **Alternative: an agent tool call that writes the log**, as spec-workflow-mcp does. It costs tokens on every task, which is exactly what this project avoids.

### D2. Git checkpoints without touching the user's index
Only if `git rev-parse --is-inside-work-tree` succeeds:
1. Copy `.git/index` to a temporary file, which reuses the stat cache so large repos stay fast.
2. Run `git add -A -- . ":(exclude)openspec"` with `GIT_INDEX_FILE` pointing at the temporary file.
3. Run `git write-tree` to get a tree id, then delete the temporary index.
- **Startup checkpoint:** runs after the server is listening and the URL is printed, so it never delays startup; completions detected before it finishes wait for it.
- **Statistics:** `git diff-tree -r -M --numstat` plus `--name-status` between the previous checkpoint and the new one. The first checkpoint is taken when the dashboard starts.
- The trees exist only as loose git objects (no refs, stash or commits). They are needed only during the session, and the statistics are copied into the log at once.
- **Alternative: parse `git log`.** That only works if the agent commits after each task.

### D3. Append-only JSON Lines storage
- `<change>/.stargaze/log.jsonl`, one entry per line:
  - `{v:1, type: "task-complete"|"reconciled"|"note", source: "watcher"|"startup"|"agent", taskId, taskText, section, at`
  - `files?: [{path, status, from?, added, removed}], totals?, sharedWith?, noStats?: "no-git"|"git-error", note?}`
  - `from` is the old path of a renamed file; `added`/`removed` are null for binary files. `noStats` says why an entry that could have had statistics has none.
- Appends only; a corrupt line is skipped with a warning.
- **Code location:** `src/stargaze/logs.ts` (store), `src/stargaze/git-checkpoint.ts` (checkpoints), and `src/stargaze/log-service.ts` (completion detection, catch-up).

### D4. Catching up and notes
- At startup, each completed task with no entry gets a `reconciled` entry without statistics.
- `stargaze log` appends a `note` line and prints one line. The UI merges a note into the latest entry for that task.

### D5. Server, watcher, and UI
- **Endpoints:** `GET /api/changes/:name/log`, `GET /api/history/:name/log` (archived changes), and `GET /api/logs?q=&change=` (search over task text, notes, and file paths, across active and archived changes). Read-only, so no POST guard is needed.
- **Watcher scope:** a new row maps `changes/<name>/.stargaze/log.jsonl` → `log:<name>`. The `.stargaze/` folder itself (created or deleted) maps to both `reviews:<name>` and `log:<name>`.
- **UI:** an "Implementation log" link on the change page opens the timeline; a "Logs" entry is added to the app navigation for the project-wide page. Archived changes show their log read-only.

## Risks / Trade-offs

- [Completions made while the dashboard is closed have no statistics] → They get `reconciled` entries, labeled clearly. The docs say to keep the dashboard open during apply sessions.
- [Several tasks checked in one save share one checkpoint] → The statistics go on the first task and the others are marked `sharedWith`. The UI makes this visible instead of guessing.
- [Loose git objects are created by checkpoints] → They are unreachable and removed by normal `git gc`. This is documented. Stargaze never creates refs or commits.
- [`.stargaze/` folders show up in the user's git status] → This is intended, so the record is versioned. The docs explain how to gitignore them if unwanted.
- [Checkpoints are slow on very large repos] → The copied index keeps the stat cache, so `git add -A` only re-hashes changed files; checkpoints run off the request path.

## Migration Plan

No migration: changes without `log.jsonl` show an empty log, and on first start existing completed tasks get `reconciled` entries. To stop logging, delete the `.stargaze/log.jsonl` files; nothing else in the project depends on them.
