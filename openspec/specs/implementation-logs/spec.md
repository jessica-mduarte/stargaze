# implementation-logs Specification

## Purpose

Keeps a searchable record of what was implemented for each task — when it was completed and which files and lines changed — captured automatically from the project's files and git, without spending agent tokens.

## Requirements

### Requirement: Automatic entry on task completion
While the dashboard runs, when a task in a change's tasks file changes from not complete to complete (`[x]`/`[X]`), Stargaze SHALL append a log entry for that change recording the task id (when numbered), task text, section, completion time, and source `watcher`.

#### Scenario: Agent finishes a task
- **WHEN** `- [ ] 2.1 Add routes` becomes `- [x] 2.1 Add routes` in `add-login/tasks.md`
- **THEN** a log entry for task `2.1` "Add routes" is appended to `add-login`'s log

#### Scenario: Several tasks checked at once
- **WHEN** tasks 2.1 and 2.2 are checked in the same save
- **THEN** one entry is recorded for each task, and the file statistics of that save are attached to the first and noted as shared by the second

#### Scenario: Task unchecked
- **WHEN** a completed task is changed back to `[ ]`
- **THEN** no new completion entry is written, and the task's existing entries are shown as "reopened" in the log view

### Requirement: File statistics from git
When the project is inside a git work tree, each automatic entry SHALL record the files added, modified, deleted, or renamed and their added and removed line counts since the previous log checkpoint of the same project, including untracked files not ignored by git, and excluding the `openspec/` folder. Stargaze MUST NOT change the user's git index, branches, stash list, commits, or working tree.

#### Scenario: Code changed for a task
- **WHEN** the agent edits `src/routes.ts` (+40 −5) and creates `src/auth.ts` (+60) and then checks task 2.1
- **THEN** the entry lists both files with those line counts and totals of 2 files, +100, −5

#### Scenario: Git state untouched
- **WHEN** entries are recorded during a session
- **THEN** `git status`, `git stash list`, and `git log` show the same results as without Stargaze

#### Scenario: No git
- **WHEN** the project is not a git repository or git is not installed
- **THEN** entries are still recorded, without file statistics, and the log view says statistics need git

### Requirement: Catch up on missed completions
When the dashboard starts, it SHALL compare each change's completed tasks with its log and SHALL add a `reconciled` entry, without file statistics, for each completed task that has no entry, marked as recorded late.

#### Scenario: Tasks completed while dashboard was closed
- **WHEN** tasks 3.1 and 3.2 were checked while no dashboard was running
- **THEN** on the next start both get `reconciled` entries and the log view labels them "completed while the dashboard was closed"

### Requirement: Optional agent note
`stargaze log <change> <task-id> "<note>"` SHALL attach a short free-text note to the latest entry for that task (or create a `note` entry if none exists) and print one confirmation line. Logging SHALL never require this command.

#### Scenario: Agent adds a note
- **WHEN** an agent runs `stargaze log add-login 2.1 "Used bcrypt; rate limit TBD"`
- **THEN** the note is shown on task 2.1's entry and the command prints one line

### Requirement: Log storage
Log entries SHALL be stored as append-only JSON Lines in `<change>/.stargaze/log.jsonl`, so they are versioned with the project and move with the change when archived; a corrupt line SHALL be skipped with a warning without losing other entries.

#### Scenario: Corrupted line
- **WHEN** one line of `log.jsonl` is not valid JSON
- **THEN** the log view shows all other entries and a warning about one unreadable entry

### Requirement: View and search logs
The dashboard SHALL show each change's log as a timeline grouped by task, reachable from the change page, with totals of files and lines changed, and SHALL provide a project-wide logs page searchable by text across task text, notes, and file paths, filterable by change.

#### Scenario: Find where a file changed
- **WHEN** the user searches the logs page for `routes.ts`
- **THEN** every entry that touched a file whose path contains `routes.ts` is listed with its change and task

#### Scenario: Archived change log
- **WHEN** the user opens the log of an archived change
- **THEN** its entries are shown read-only, with the same totals

#### Scenario: Open a change's log
- **WHEN** the user clicks the log link on the `add-login` change page
- **THEN** the timeline of `add-login`'s entries is shown, grouped by task
