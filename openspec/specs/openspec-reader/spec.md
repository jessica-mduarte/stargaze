# openspec-reader Specification

## Purpose

Builds an accurate, read-only picture of an OpenSpec project directly from its files, matching how OpenSpec itself computes status and progress, and keeps that picture current as files change.

## Requirements

### Requirement: Discover changes
The reader SHALL list every active change as each directory directly under `openspec/changes/` except `archive`, and every archived change as each directory under `openspec/changes/archive/`, deriving an archived change's date and original name from a `YYYY-MM-DD-<name>` folder name when present.

#### Scenario: Active and archived changes
- **WHEN** the project has `changes/add-login/` and `changes/archive/2026-11-02-add-signup/`
- **THEN** `add-login` is listed as active and `add-signup` is listed as archived on 2026-11-02

#### Scenario: Archive folder without date prefix
- **WHEN** an archived folder is named `old-experiment`
- **THEN** it is listed as archived with name `old-experiment` and no archive date

### Requirement: Resolve each change's schema
The reader SHALL determine a change's workflow schema from its `.openspec.yaml` `schema`, else `openspec/config.yaml` `schema`, else `spec-driven`, and SHALL load the schema definition from `openspec/schemas/<name>/schema.yaml` when present, else from the built-in `spec-driven` definition.

#### Scenario: Default schema
- **WHEN** a change has no `.openspec.yaml` and the config sets no schema
- **THEN** the change is treated as `spec-driven` with artifacts proposal, specs, design, tasks

#### Scenario: Project-local custom schema
- **WHEN** `.openspec.yaml` says `schema: lean` and `openspec/schemas/lean/schema.yaml` exists
- **THEN** the change's artifacts and dependencies come from that file

#### Scenario: Unknown schema
- **WHEN** a change names a schema that is neither built in nor present in `openspec/schemas/`
- **THEN** the change is still listed, its artifact status is reported as unknown, and its markdown files remain viewable

### Requirement: Compute artifact status like OpenSpec
For each artifact in the schema, the reader SHALL report `done` when any file matches its output path or glob, `skipped` when the change sets `skip_specs: true` and the artifact's output is under `specs/`, `ready` when all its required artifacts are done or skipped, and `blocked` otherwise, listing missing dependencies.

#### Scenario: Partially planned change
- **WHEN** a spec-driven change has only `proposal.md`
- **THEN** proposal is `done`, specs and design are `ready`, and tasks is `blocked` by specs and design

#### Scenario: Specs skipped
- **WHEN** `.openspec.yaml` sets `skip_specs: true`
- **THEN** the specs artifact is `skipped` and does not block tasks

### Requirement: Count task progress like OpenSpec
The reader SHALL count tasks in the schema's tracked tasks file using OpenSpec's checkbox rules: a list item (`-`, `*`, `+`, `1.`, `1)`) starting with a single-character checkbox is a task, and only `x` or `X` counts as complete. It SHALL additionally mark `[-]` and `[~]` tasks as in progress for display without changing the completed count.

#### Scenario: Mixed checkboxes
- **WHEN** `tasks.md` contains `- [x] 1.1 A`, `- [ ] 1.2 B`, `- [~] 1.3 C`, and `- [Link](url)`
- **THEN** the change reports 3 tasks, 1 complete, 1 in progress, and the link is not counted

#### Scenario: Matches OpenSpec totals
- **WHEN** the same project is checked with `openspec list --json`
- **THEN** each change's completed and total task counts equal OpenSpec's `completedTasks` and `totalTasks`

### Requirement: Derive change state
The reader SHALL classify each active change as `planning` (tasks artifact not done), `ready` (tasks exist, none complete or marked in progress), `in-progress` (some complete or marked in progress with `[~]` or `[-]`), or `complete` (all complete and at least one task).

#### Scenario: All tasks checked
- **WHEN** every task in a change is `[x]`
- **THEN** the change state is `complete`

#### Scenario: Work started but nothing finished
- **WHEN** a change's only started task is `- [~] 1.1 Add routes` and no task is `[x]`
- **THEN** the change state is `in-progress`

### Requirement: Read structured task list
The reader SHALL expose each task's checkbox state, optional leading number (for example `2.1`), text, nesting level, source line, and enclosing `##` section heading.

#### Scenario: Numbered task under a section
- **WHEN** `tasks.md` has `## 2. Server` followed by `- [ ] 2.1 Add routes`
- **THEN** the task has id `2.1`, text `Add routes`, section `2. Server`, and state pending

### Requirement: Section progress
For each `##` section of a change's tasks file that contains at least one task, the reader SHALL report the section heading, its completed and total task counts, and whether any of its tasks is in progress. Tasks before the first `##` heading SHALL form an unnamed section; sections without tasks SHALL be omitted.

#### Scenario: Two sections
- **WHEN** `tasks.md` has `## 1. Setup` with 3 tasks all `[x]` and `## 2. Server` with 4 tasks of which 1 is `[x]`
- **THEN** the reader reports `1. Setup` as 3/3 and `2. Server` as 1/4

#### Scenario: Section without tasks
- **WHEN** `tasks.md` ends with `## Workflow follow-up` containing only plain bullets
- **THEN** no section is reported for it

#### Scenario: Tasks before any section
- **WHEN** `tasks.md` starts with 2 tasks before its first `##` heading
- **THEN** those 2 tasks are reported in an unnamed section listed first

### Requirement: Read specs and deltas
The reader SHALL list main specs under `openspec/specs/` (including nested capability paths) with their purpose and requirement count, and for each change SHALL list its delta specs grouped by ADDED, MODIFIED, REMOVED, and RENAMED requirements.

#### Scenario: Nested capability
- **WHEN** `openspec/specs/identity/user-auth/spec.md` exists with 4 `### Requirement:` headings
- **THEN** the spec `identity/user-auth` is listed with 4 requirements

#### Scenario: Delta operations
- **WHEN** a change's delta spec has one `## ADDED Requirements` block with 2 requirements and one `## REMOVED Requirements` block with 1
- **THEN** the change shows 2 added and 1 removed requirement for that capability

### Requirement: Tolerate malformed content
The reader SHALL never stop serving the dashboard because of a malformed file; unreadable YAML, missing files, or unexpected markdown SHALL produce a per-item warning shown in the dashboard.

#### Scenario: Broken metadata file
- **WHEN** a change's `.openspec.yaml` is not valid YAML
- **THEN** the change is listed with a warning and default schema, and other changes are unaffected

### Requirement: Never modify plan files
The reader SHALL NOT create, modify, move, or delete any file in the project.

#### Scenario: Viewing the dashboard
- **WHEN** the user browses every page of the dashboard
- **THEN** no file in the project changes

### Requirement: Live updates
The reader SHALL watch the OpenSpec root and, within about one second after files settle, push the affected updates to every open dashboard page, which SHALL refresh the changed views without a manual reload. Bursts of writes SHALL be coalesced into a single update.

#### Scenario: Agent checks off a task
- **WHEN** an agent changes `- [ ] 1.2` to `- [x] 1.2` in a change's `tasks.md` while the dashboard is open
- **THEN** the change's progress bar updates on the open page without reloading

#### Scenario: New change created
- **WHEN** `openspec new change add-search` creates a new folder
- **THEN** `add-search` appears in the dashboard's change list

#### Scenario: Browser reconnects
- **WHEN** the dashboard page loses its connection to the server and reconnects
- **THEN** it reloads the current state so no update is missed
