# Proposal

## Why

When an agent works through a change, the task list shows *that* a task was finished but not *what* was done for it. Reviewing agent work, or coming back to a feature months later, is much easier with a per-task record of which files changed and by how much. spec-workflow-mcp provides this, but the agent must call a logging tool after every task, which costs tokens each time. Stargaze already watches `tasks.md` (from `add-stargaze-dashboard`), so it can build the same record automatically from checkbox changes and git, with no agent involvement.

## What Changes

- **Automatic entries:** when a task checkbox turns `[x]` while the dashboard runs, Stargaze appends a log entry for that task.
- **File statistics from git:** each entry lists files added, modified, deleted, or renamed with line counts since the previous entry, computed without touching the user's index, branches, stash, or commits. Without git, entries are still recorded without statistics.
- **Catch-up:** tasks completed while the dashboard was closed get `reconciled` entries on the next start.
- **Optional note:** `stargaze log <change> <task> "<note>"` attaches a one-line note; logging never requires it.
- **Storage:** append-only `<change>/.stargaze/log.jsonl`, versioned with the project and archived with the change.
- **Views:** a per-change log timeline reachable from the change page, and a project-wide logs page searchable by task text, notes, and file paths.

## Capabilities

### New Capabilities
- `implementation-logs`: Automatic per-task implementation records derived from task completion and git working-tree changes, their storage, and viewing and searching them.

### Modified Capabilities
<!-- None: the change page link and logs page are owned by implementation-logs. -->

## Impact

- Depends on `add-stargaze-dashboard` (reader, task parser, watcher, server, app shell) being implemented first. Independent of `add-artifact-approvals`.
- New code in `src/stargaze/` (log store, git checkpoints), `src/cli/` (`log`), `src/server/` (log endpoints), and `web/` (timeline, logs page, nav entry).
- Writes into user projects: `<change>/.stargaze/log.jsonl`. Git checkpoints create unreachable loose objects in `.git/objects` (removed by normal `git gc`); no refs, commits, or index changes.
- Optional runtime dependency on `git`.
- **Lightweight impact:**
  - No new npm dependencies.
  - Background work: each task completion runs about four short `git` processes. A checkpoint at startup runs `git add -A` on a temporary index; it starts after the server is listening, so it never delays opening the dashboard, and its cost grows with the number of changed files.
  - Disk: each checkpoint stores changed files as loose git objects until `git gc` removes them; `log.jsonl` grows by one line per task.
